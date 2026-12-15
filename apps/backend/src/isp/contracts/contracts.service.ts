import { Injectable, NotFoundException, ConflictException, BadRequestException, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { normalizePppoeCredential } from '../../common/utils/normalize-pppoe.util';
import { CreateContractDto } from './dto/create-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { ContractStatus } from './contract.entity';
import {
  formatResolvedAddress,
  formatResolvedAddressFicha,
  resolveContractInstallationAddress,
} from './contract-installation-address.util';
import { contractNasNameExpr } from '../common/contract-nas-name.sql';
import { ServiceOrdersService } from '../service-orders/service-orders.service';
import {
  MikrotikService,
  MIKROTIK_SUSPENDED_PROFILE,
  buildMikrotikRateLimit,
  mikrotikVpnOptionsFromNas,
} from '../nas/mikrotik.service';
import { NasService } from '../nas/nas.service';
import { nasLinkedToPopSql } from '../nas/nas-pop.util';
import { PppoeService } from '../pppoe/pppoe.service';
import { RadiusService } from '../radius/radius.service';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { EfiService } from '../gateways/efi/efi.service';
import { AsaasService } from '../gateways/asaas/asaas.service';
import { LytexService } from '../gateways/lytex/lytex.service';
import { SicrediService } from '../gateways/sicredi/sicredi.service';
import { GatewaysService } from '../gateways/gateways.service';
import {
  assertActivePaymentAccountForContract,
  assertPaymentAccountActive,
  assertSingleActiveAccountOrThrow,
  resolvePaymentAccount,
} from '../gateways/gateway-billing.util';
import { OnuService } from '../olt/onu.service';
import { OccurrencesService } from '../occurrences/occurrences.service';
import { OccurrenceServiceOrdersService } from '../occurrences/occurrence-service-orders.service';
import { CarneService } from '../financial/carne.service';
import { NfcomService } from '../nfcom/nfcom.service';
import { assertAllowedDueDay } from '../company/due-days.util';
import { InternalBillingService } from '../gateways/internal/internal-billing.service';
import {
  isTechnologyAllowedForMedium,
  isValidAnatelDiciAccessMedium,
  isValidAnatelDiciAccessTechnology,
} from '../anatel/anatel-dici-access.constants';
import { normalizeMacAddress } from '../../common/utils/normalize-mac.util';
import { lookupMacVendor } from '../../common/utils/lookup-mac-vendor.util';
import {
  buildRadiusUsername,
  RADIUS_ACCT_NOT_STALE_SQL,
} from '../radius/huawei-vsa.util';
import {
  getUnifiedBillingGroup,
  saveUnifiedBillingGroup,
} from './unified-billing.util';

interface LogContext {
  userId?: string;
  userName?: string;
  ipAddress?: string;
  action?: string;
}

@Injectable()
export class ContractsService {
  private readonly logger = new Logger(ContractsService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private serviceOrdersService: ServiceOrdersService,
    private mikrotikService: MikrotikService,
    private nasService: NasService,
    private pppoeService: PppoeService,
    private radiusService: RadiusService,
    private activityLogsService: ActivityLogsService,
    private efiService: EfiService,
    private asaasService: AsaasService,
    private lytexService: LytexService,
    private sicrediService: SicrediService,
    private gatewaysService: GatewaysService,
    private onuService: OnuService,
    private occurrencesService: OccurrencesService,
    private occurrenceServiceOrdersService: OccurrenceServiceOrdersService,
    private carneService: CarneService,
    private internalBillingService: InternalBillingService,
    private nfcomService: NfcomService,
  ) {}

  private allowsPlanChange(status?: string): boolean {
    return status === 'active' || status === 'inactive' || status === 'suspended';
  }

  /**
   * Contrato nao cancelado que ja usa o login.
   * excludeContractId ignora o proprio contrato na troca de login.
   */
  async checkPppoeUsername(
    providerSlug: string,
    username: string | undefined | null,
    excludeContractId?: number,
  ): Promise<{
    exists: boolean;
    username?: string;
    contract_id?: number;
    client_id?: number;
    client_name?: string;
    contract_status?: string;
  }> {
    const trimmed = normalizePppoeCredential(username);
    if (!trimmed) return { exists: false };

    const schema = `provix_isp_${providerSlug}`;
    const params: Array<string | number> = [trimmed];
    let sql = `
      SELECT ct.id, ct.client_id, ct.status, cl.name AS client_name
      FROM \`${schema}\`.\`contracts\` ct
      LEFT JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
      WHERE LOWER(ct.pppoe_username) = LOWER(?)
        AND ct.status <> 'cancelled'
        AND ct.deleted_at IS NULL
    `;
    if (excludeContractId != null && Number.isFinite(excludeContractId)) {
      sql += ' AND ct.id <> ?';
      params.push(excludeContractId);
    }
    sql += ' LIMIT 1';
    const [row] = await this.dataSource.query(sql, params);
    if (!row) return { exists: false };

    return {
      exists: true,
      username: trimmed,
      contract_id: Number(row.id),
      client_id: row.client_id != null ? Number(row.client_id) : undefined,
      client_name: row.client_name || undefined,
      contract_status: row.status || undefined,
    };
  }

  /** Impede dois contratos nao cancelados com o mesmo login PPPoE. */
  private async assertUniquePppoeUsername(
    providerSlug: string,
    username: string | undefined | null,
    excludeContractId?: number,
  ): Promise<void> {
    const found = await this.checkPppoeUsername(providerSlug, username, excludeContractId);
    if (found.exists) {
      throw new BadRequestException(
        `Login PPPoE ${found.username} ja existe no contrato #${found.contract_id}.`,
      );
    }
  }

  private formatDateISO(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private referenceMonth(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  private decryptPassword(encrypted: string): string {
    const [ivHex, encryptedHex] = encrypted.split(':');
    const key = crypto.scryptSync(process.env.JWT_SECRET || 'default', 'provix-nas', 32);
    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([decipher.update(Buffer.from(encryptedHex, 'hex')), decipher.final()]).toString();
  }

  private async getNas(providerSlug: string, nasId: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [nas] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`nas\` WHERE id = ?`, [nasId]);
    return nas;
  }

  private async getPlanMikrotikInfo(
    providerSlug: string,
    planId: number | string,
  ): Promise<{ profile: string; rateLimit: string }> {
    const schema = `provix_isp_${providerSlug}`;
    const [plan] = await this.dataSource.query(
      `SELECT name, mikrotik_profile, download_mbps, upload_mbps FROM \`${schema}\`.\`service_plans\` WHERE id = ?`,
      [planId],
    );
    const profile = plan?.mikrotik_profile?.trim()
      || this.mikrotikService.resolvePlanProfile(plan?.name || 'default');
    const rateLimit = buildMikrotikRateLimit(plan?.download_mbps || 0, plan?.upload_mbps || 0);
    return { profile, rateLimit };
  }

  private async getPlanProfile(providerSlug: string, planId: number | string): Promise<string> {
    const info = await this.getPlanMikrotikInfo(providerSlug, planId);
    return info.profile;
  }

  private async getPlanBandwidth(
    providerSlug: string,
    planId: number | string,
  ): Promise<{ downloadMbps: number; uploadMbps: number }> {
    const schema = `provix_isp_${providerSlug}`;
    const [plan] = await this.dataSource.query(
      `SELECT download_mbps, upload_mbps FROM \`${schema}\`.\`service_plans\` WHERE id = ?`,
      [planId],
    );
    return {
      downloadMbps: Number(plan?.download_mbps || 0),
      uploadMbps: Number(plan?.upload_mbps || 0),
    };
  }

  private async getNasForContract(providerSlug: string, contract: { nas_id?: number | string; pop_id?: number | string }) {
    const schema = `provix_isp_${providerSlug}`;

    // NAS explicitamente vinculado: aceita mikrotik_api OU radius_nas
    if (contract.nas_id) {
      const [nas] = await this.dataSource.query(
        `SELECT * FROM \`${schema}\`.\`nas\`
         WHERE id = ? AND is_active = 1 AND type IN ('mikrotik_api', 'radius_nas')
         LIMIT 1`,
        [contract.nas_id],
      );
      if (nas) return nas;
    }

    if (contract.pop_id) {
      const [nas] = await this.dataSource.query(
        `SELECT n.* FROM \`${schema}\`.\`nas\` n
         WHERE ${nasLinkedToPopSql(schema, 'n')} AND n.is_active = 1 AND n.type = 'mikrotik_api'
         LIMIT 1`,
        [contract.pop_id, contract.pop_id],
      );
      if (nas) return nas;
    }

    const [fallback] = await this.dataSource.query(
      `SELECT * FROM \`${schema}\`.\`nas\` WHERE is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
    );
    return fallback || null;
  }

  /** Faixa de bloqueio do NAS (radius_bloqueio_cidr), com fallback para blocking_pool. */
  private resolveRadiusBloqueioCidr(nas: {
    radius_bloqueio_cidr?: string | null;
    blocking_pool?: string | null;
  }): string {
    const cidr = String(nas?.radius_bloqueio_cidr || nas?.blocking_pool || '10.24.0.0/22').trim();
    return cidr || '10.24.0.0/22';
  }

  /** Porta CoA/Disconnect do provedor (provix_core.providers.radius_coa_port). Fallback 3799. */
  private async getProviderCoaPort(providerSlug: string): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT radius_coa_port FROM \`provix_core\`.\`providers\` WHERE slug = ? LIMIT 1`,
      [providerSlug],
    );
    return this.radiusService.resolveCoaPort(row?.radius_coa_port);
  }

  private async persistResolvedNas(
    providerSlug: string,
    contractId: number | string,
    nas: { id: number; pop_id?: number | null },
  ) {
    if (!nas?.id) return;
    const schema = `provix_isp_${providerSlug}`;
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET nas_id = COALESCE(nas_id, ?), pop_id = COALESCE(pop_id, ?), updated_at = NOW() WHERE id = ?`,
      [nas.id, nas.pop_id ?? null, contractId],
    );
  }

  private async applyMikrotik(
    providerSlug: string,
    contract: { id?: number | string; nas_id?: number | string; pop_id?: number | string; pppoe_username?: string },
    action: (nas: any, password: string) => Promise<void>,
  ): Promise<{ applied: boolean; warning?: string }> {
    if (!contract.pppoe_username?.trim()) {
      return { applied: false, warning: 'Contrato sem login PPPoE — Mikrotik não alterado' };
    }

    const nas = await this.getNasForContract(providerSlug, contract);
    if (!nas) {
      return { applied: false, warning: 'Nenhum NAS Mikrotik ativo encontrado — vincule NAS ao contrato ou POP' };
    }
    if (nas.type !== 'mikrotik_api') {
      return { applied: false, warning: `NAS tipo ${nas.type} nao e Mikrotik API` };
    }
    if (!nas.password_encrypted) {
      return { applied: false, warning: 'NAS sem senha API configurada' };
    }

    if (contract.id) {
      await this.persistResolvedNas(providerSlug, contract.id, nas);
    }

    const password = this.decryptPassword(nas.password_encrypted);
    try {
      await action(nas, password);
      return { applied: true };
    } catch (e: any) {
      return { applied: false, warning: e?.message || 'Erro ao sincronizar Mikrotik' };
    }
  }

  /**
   * Espelha applyMikrotik para NAS radius_nas: try/catch sem propagar erro.
   * action recebe o NAS e o radius_secret ja descriptografado (quando existir).
   */
  private async applyRadius(
    providerSlug: string,
    contract: { id?: number | string; nas_id?: number | string; pop_id?: number | string; pppoe_username?: string },
    action: (nas: any, radiusSecret: string) => Promise<void>,
  ): Promise<{ applied: boolean; warning?: string }> {
    if (!contract.pppoe_username?.trim()) {
      return { applied: false, warning: 'Contrato sem login PPPoE — RADIUS nao alterado' };
    }

    const nas = await this.getNasForContract(providerSlug, contract);
    if (!nas) {
      return { applied: false, warning: 'Nenhum NAS RADIUS ativo encontrado — vincule o NAS radius_nas ao contrato' };
    }
    if (nas.type !== 'radius_nas') {
      return { applied: false, warning: `NAS tipo ${nas.type} nao e radius_nas` };
    }

    if (contract.id) {
      await this.persistResolvedNas(providerSlug, contract.id, nas);
    }

    let radiusSecret = '';
    if (nas.radius_secret) {
      try {
        radiusSecret = this.decryptPassword(nas.radius_secret);
      } catch {
        radiusSecret = String(nas.radius_secret);
      }
    }

    try {
      await action(nas, radiusSecret);
      return { applied: true };
    } catch (e: any) {
      return { applied: false, warning: e?.message || 'Erro ao sincronizar RADIUS' };
    }
  }

  private contractRemoteAddressParam(ipAddress: string | null | undefined): string | undefined {
    const trimmed = ipAddress?.trim();
    return trimmed || undefined;
  }

  private async syncPppoeSecretForContract(
    providerSlug: string,
    contract: {
      id?: number | string;
      nas_id?: number | string;
      pop_id?: number | string;
      service_plan_id?: number | string;
      pppoe_username?: string;
      pppoe_password?: string;
      status?: string;
      ip_address?: string | null;
    },
    options?: { remoteAddress?: string; enable?: boolean },
  ): Promise<{ applied: boolean; warning?: string }> {
    if (!contract.pppoe_username?.trim() || !contract.pppoe_password) {
      return { applied: false, warning: 'Contrato sem login ou senha PPPoE configurados' };
    }

    const { profile, rateLimit } = await this.getPlanMikrotikInfo(
      providerSlug,
      contract.service_plan_id!,
    );
    const suspended = contract.status === 'suspended';
    const profileName = suspended ? MIKROTIK_SUSPENDED_PROFILE : profile;
    const enable = options?.enable ?? (contract.status !== 'cancelled' && contract.status !== 'inactive');
    const remoteAddress =
      options?.remoteAddress !== undefined
        ? options.remoteAddress
        : this.contractRemoteAddressParam(contract.ip_address);

    return this.applyMikrotik(providerSlug, contract, async (nas, password) => {
      await this.mikrotikService.syncPppoeSecret(
        nas.host,
        nas.port,
        nas.username,
        password,
        contract.pppoe_username!,
        contract.pppoe_password!,
        profileName,
        rateLimit,
        enable,
        mikrotikVpnOptionsFromNas(nas),
        remoteAddress,
      );
    });
  }

  private contractSelectExtras(schema: string) {
    const nasName = contractNasNameExpr(schema, 'co');
    return `cl.name as client_name, sp.name as plan_name, p.name as pop_name, ${nasName} AS nas_name`;
  }

  private async hasDiciFiberLink(schema: string, contractId: number | string): Promise<boolean> {
    const [contractOnu] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.\`contract_onus\` WHERE contract_id = ? LIMIT 1`,
      [contractId],
    );
    if (contractOnu) return true;

    const [authorizedOnu] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.\`authorized_onus\` WHERE contract_id = ? AND status = 'active' LIMIT 1`,
      [contractId],
    );
    return !!authorizedOnu;
  }

  private normalizeMacAddressOrThrow(value?: string | null): string | null {
    if (value === undefined || value === null || String(value).trim() === '') {
      return null;
    }
    const normalized = normalizeMacAddress(value);
    if (!normalized) {
      throw new BadRequestException(
        'MAC Address invalido. Use o formato AA:BB:CC:DD:EE:FF ou 12 caracteres hexadecimais.',
      );
    }
    return normalized;
  }

  private validateDiciAccessFields(accessMedium?: string, accessTechnology?: string) {
    if (!accessMedium && !accessTechnology) return;

    if (!accessMedium || !accessTechnology) {
      throw new BadRequestException('Informe meio de transmissao e tecnologia de acesso DICI');
    }
    if (!isValidAnatelDiciAccessMedium(accessMedium)) {
      throw new BadRequestException('Meio de transmissao DICI invalido');
    }
    if (!isValidAnatelDiciAccessTechnology(accessTechnology)) {
      throw new BadRequestException('Tecnologia de acesso DICI invalida');
    }
    if (!isTechnologyAllowedForMedium(accessMedium, accessTechnology)) {
      throw new BadRequestException('Tecnologia incompativel com o meio de transmissao selecionado');
    }
  }

  /** Preenche gateway ausente a partir de fatura ou gateway unico do provedor. */
  private async enrichGateway(providerSlug: string, contract: any, persist = true) {
    if (!contract || contract.gateway) return contract;

    const schema = `provix_isp_${providerSlug}`;
    const [invoice] = await this.dataSource.query(
      `SELECT gateway FROM \`${schema}\`.invoices WHERE contract_id = ? AND gateway IS NOT NULL ORDER BY id DESC LIMIT 1`,
      [contract.id],
    );

    let resolved: string | null = invoice?.gateway || null;
    if (!resolved) {
      try {
        const configured = await this.gatewaysService.getConfigured(providerSlug);
        if (configured.length === 1) {
          resolved = configured[0].value;
        }
      } catch {
        resolved = null;
      }
    }

    if (resolved) {
      contract.gateway = resolved;
      if (!contract.payment_type && contract.payment_method) {
        contract.payment_type = contract.payment_method;
      }
      if (persist && contract.id) {
        await this.dataSource.query(
          `UPDATE \`${schema}\`.contracts SET gateway = COALESCE(gateway, ?), payment_type = COALESCE(payment_type, payment_method) WHERE id = ?`,
          [resolved, contract.id],
        );
      }
    }

    return contract;
  }

  async findAll(
    providerSlug: string,
    filters?: {
      clientId?: string;
      status?: string;
      search?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const schema = `provix_isp_${providerSlug}`;
    const page = filters?.page || 1;
    const limit = filters?.limit || 15;
    const offset = (page - 1) * limit;
    let where = 'WHERE co.deleted_at IS NULL';
    const params: any[] = [];
    if (filters?.clientId) { where += ' AND co.client_id = ?'; params.push(filters.clientId); }
    if (filters?.status) { where += ' AND co.status = ?'; params.push(filters.status); }
    const search = filters?.search?.trim();
    if (search) {
      const like = `%${search}%`;
      where +=
        ' AND (cl.name LIKE ? OR cl.cpf_cnpj LIKE ? OR CAST(co.id AS CHAR) LIKE ? OR co.pppoe_username LIKE ?)';
      params.push(like, like, like, like);
    }

    const joinClients = 'LEFT JOIN `' + schema + '`.`clients` cl ON co.client_id = cl.id';
    const [cnt] = await this.dataSource.query(
      `SELECT COUNT(*) as total FROM \`${schema}\`.\`contracts\` co ${joinClients} ${where}`,
      params,
    );
    const extras = this.contractSelectExtras(schema);
    const data = await this.dataSource.query(
      `SELECT co.*, ${extras} FROM \`${schema}\`.\`contracts\` co ${joinClients} LEFT JOIN \`${schema}\`.\`service_plans\` sp ON co.service_plan_id = sp.id LEFT JOIN \`${schema}\`.\`pops\` p ON co.pop_id = p.id LEFT JOIN \`${schema}\`.\`nas\` n ON co.nas_id = n.id ${where} ORDER BY cl.name ASC, co.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    return { data, total: +cnt.total, page, limit, totalPages: Math.ceil(+cnt.total / limit) };
  }

  async findOne(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const extras = this.contractSelectExtras(schema);
    const [contract] = await this.dataSource.query(
      `SELECT co.*, ${extras},
        cl.cpf_cnpj,
        cl.address_street, cl.address_number, cl.address_complement, cl.address_neighborhood,
        cl.address_city, cl.address_state, cl.address_ibge_code, cl.address_zone, cl.address_zip,
        cl.address_lat, cl.address_lng
       FROM \`${schema}\`.\`contracts\` co LEFT JOIN \`${schema}\`.\`clients\` cl ON co.client_id = cl.id LEFT JOIN \`${schema}\`.\`service_plans\` sp ON co.service_plan_id = sp.id LEFT JOIN \`${schema}\`.\`pops\` p ON co.pop_id = p.id LEFT JOIN \`${schema}\`.\`nas\` n ON co.nas_id = n.id WHERE co.id = ? AND co.deleted_at IS NULL`, [id]
    );
    if (!contract) throw new NotFoundException('Contrato não encontrado');
    const enriched = await this.enrichGateway(providerSlug, contract);
    try {
      enriched.dici_fiber_link = await this.hasDiciFiberLink(schema, id);
    } catch {
      enriched.dici_fiber_link = false;
    }
    const resolved = this.attachResolvedInstallation(enriched);
    resolved.mac_vendor = null;
    if (resolved.mac_address) {
      try {
        const hit = await lookupMacVendor(this.dataSource, resolved.mac_address);
        resolved.mac_vendor = hit?.vendor ?? null;
      } catch {
        resolved.mac_vendor = null;
      }
    }
    resolved.portal_password = null;
    try {
      const [access] = await this.dataSource.query(
        `
        SELECT portal_password
        FROM \`${schema}\`.\`client_pre_registrations\`
        WHERE contract_id = ? OR client_id = ?
        ORDER BY CASE WHEN contract_id = ? THEN 0 ELSE 1 END, id DESC
        LIMIT 1
        `,
        [id, resolved.client_id, id],
      );
      resolved.portal_password = access?.portal_password || null;
    } catch {
      resolved.portal_password = null;
    }
    return resolved;
  }

  private attachResolvedInstallation(contract: any) {
    const resolved = resolveContractInstallationAddress(contract, contract);
    contract.installation_address_resolved = {
      street: resolved.street,
      number: resolved.number,
      complement: resolved.complement,
      neighborhood: resolved.neighborhood,
      city: resolved.city,
      state: resolved.state,
      zip: resolved.zip,
      ibgeCode: resolved.ibgeCode,
      zone: resolved.zone,
      lat: resolved.lat,
      lng: resolved.lng,
      freeText: resolved.freeText,
      source: resolved.source,
      same_as_client: resolved.source === 'client',
      formatted: formatResolvedAddressFicha(resolved),
    };
    return contract;
  }

  async findByClient(providerSlug: string, clientId: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const extras = this.contractSelectExtras(schema);
    const rows = await this.dataSource.query(
      `SELECT co.*, ${extras}, n.type AS nas_type,
        cl.address_street, cl.address_number, cl.address_complement, cl.address_neighborhood,
        cl.address_city, cl.address_state, cl.address_ibge_code, cl.address_zone, cl.address_zip,
        cl.address_lat, cl.address_lng
       FROM \`${schema}\`.\`contracts\` co LEFT JOIN \`${schema}\`.\`clients\` cl ON co.client_id = cl.id LEFT JOIN \`${schema}\`.\`service_plans\` sp ON co.service_plan_id = sp.id LEFT JOIN \`${schema}\`.\`pops\` p ON co.pop_id = p.id LEFT JOIN \`${schema}\`.\`nas\` n ON co.nas_id = n.id WHERE co.client_id = ? AND co.deleted_at IS NULL ORDER BY co.created_at DESC`,
      [clientId],
    );
    const withAddress = rows.map((row: any) => this.attachResolvedInstallation(row));
    return this.attachOnlineFlags(providerSlug, schema, withAddress);
  }

  async setUnifiedBilling(
    providerSlug: string,
    clientId: number,
    dto: { enabled: boolean; contract_ids?: number[] },
    logContext?: LogContext,
  ) {
    const result = await saveUnifiedBillingGroup(
      this.dataSource,
      providerSlug,
      clientId,
      Boolean(dto.enabled),
      dto.contract_ids || [],
    );

    try {
      await this.activityLogsService.log(providerSlug, {
        clientId,
        contractId: result.parentId || undefined,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: result.parentId
          ? `Contrato #${result.parentId}`
          : `Cliente #${clientId}`,
        action: result.parentId
          ? `Cobranca unificada ativada — principal #${result.parentId} — contratos ${result.memberIds.join(', ')}`
          : 'Cobranca unificada desativada',
        ipAddress: logContext?.ipAddress,
      });
    } catch (logError: any) {
      console.error('[ActivityLog] Falha ao registrar log de auditoria:', logError?.message);
    }

    return {
      message: result.parentId
        ? `Cobranca unificada ativada. Principal: contrato #${result.parentId}`
        : 'Cobranca unificada desativada',
      parent_id: result.parentId,
      contract_ids: result.memberIds,
    };
  }

  /**
   * Online/offline so no banco — sem chamada ao vivo ao equipamento.
   * radius_nas: radacct aberto + provider_slug + janela anti-fantasma (3h).
   * mikrotik_api: pppoe_sessions com disconnected_at IS NULL.
   */
  private async attachOnlineFlags(
    providerSlug: string,
    schema: string,
    rows: any[],
  ): Promise<any[]> {
    if (!rows.length) return rows;

    const radiusUsernames = [
      ...new Set(
        rows
          .filter((r) => r.nas_type === 'radius_nas' && String(r.pppoe_username || '').trim())
          .map((r) => buildRadiusUsername(r.pppoe_username, providerSlug)),
      ),
    ].filter(Boolean);

    const mikrotikIds = rows
      .filter((r) => r.nas_type === 'mikrotik_api')
      .map((r) => r.id)
      .filter((id) => id != null);

    const onlineRadius = new Set<string>();
    const onlineMikrotik = new Set<string>();

    if (radiusUsernames.length) {
      const placeholders = radiusUsernames.map(() => '?').join(',');
      const onlineRows = await this.dataSource.query(
        `SELECT DISTINCT username FROM \`provix_radius\`.\`radacct\`
         WHERE provider_slug = ?
           AND acctstoptime IS NULL
           AND ${RADIUS_ACCT_NOT_STALE_SQL}
           AND username IN (${placeholders})`,
        [providerSlug, ...radiusUsernames],
      );
      for (const row of onlineRows) {
        if (row?.username) onlineRadius.add(String(row.username));
      }
    }

    if (mikrotikIds.length) {
      const placeholders = mikrotikIds.map(() => '?').join(',');
      const sessRows = await this.dataSource.query(
        `SELECT DISTINCT contract_id FROM \`${schema}\`.\`pppoe_sessions\`
         WHERE disconnected_at IS NULL AND contract_id IN (${placeholders})`,
        mikrotikIds,
      );
      for (const row of sessRows) {
        if (row?.contract_id != null) onlineMikrotik.add(String(row.contract_id));
      }
    }

    return rows.map((row) => {
      let is_online = false;
      if (row.nas_type === 'radius_nas') {
        const username = buildRadiusUsername(row.pppoe_username, providerSlug);
        is_online = !!username && onlineRadius.has(username);
      } else if (row.nas_type === 'mikrotik_api') {
        is_online = onlineMikrotik.has(String(row.id));
      }
      row.is_online = is_online;
      return row;
    });
  }

  /**
   * API Publica v1 — allow-list de colunas de contrato.
   * Revisao: 2026-07-05 — omitidos: pppoe_password, portal_password_hash, mikrotik_sync_error, etc.
   * Expostos: id, type, status, start_date, end_date, price, due_day, pppoe_username,
   * ip_address, service_plan_id, pop_id, mikrotik_synced, created_at, notes, is_online
   */
  private contractPublicSelect(schema: string) {
    return `
      co.id, co.type, co.status, co.start_date, co.end_date, co.price, co.due_day,
      co.pppoe_username, co.ip_address, co.service_plan_id, co.pop_id, co.mikrotik_synced,
      co.created_at, co.notes
    `;
  }

  async findByClientPublic(providerSlug: string, clientId: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const rows = await this.dataSource.query(
      `
      SELECT ${this.contractPublicSelect(schema)}, n.type AS nas_type
      FROM \`${schema}\`.\`contracts\` co
      LEFT JOIN \`${schema}\`.\`nas\` n ON n.id = co.nas_id
      WHERE co.client_id = ?
      ORDER BY co.created_at DESC
    `,
      [clientId],
    );
    return this.attachOnlineFlagsSafe(providerSlug, schema, rows);
  }

  async findOnePublic(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [contract] = await this.dataSource.query(
      `
      SELECT ${this.contractPublicSelect(schema)}, n.type AS nas_type
      FROM \`${schema}\`.\`contracts\` co
      LEFT JOIN \`${schema}\`.\`nas\` n ON n.id = co.nas_id
      WHERE co.id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!contract) throw new NotFoundException('Contrato não encontrado');
    const [withFlag] = await this.attachOnlineFlagsSafe(providerSlug, schema, [contract]);
    return withFlag;
  }

  async findPublicByDocument(providerSlug: string, cpfCnpj: string) {
    const schema = `provix_isp_${providerSlug}`;
    const digits = cpfCnpj.replace(/\D/g, '');
    return this.dataSource.query(
      `
      SELECT
        ct.id,
        ct.status,
        ct.due_day,
        ct.price,
        sp.name AS plan_name,
        cl.id AS client_id,
        cl.name AS client_name,
        cl.cpf_cnpj,
        cl.address_street,
        cl.address_number,
        cl.address_complement,
        cl.address_neighborhood,
        cl.address_city,
        cl.address_state,
        (
          SELECT COUNT(*)
          FROM \`${schema}\`.\`invoices\` i
          WHERE i.contract_id = ct.id AND i.status IN ('pending', 'overdue')
        ) AS open_invoices,
        (
          SELECT COALESCE(SUM(COALESCE(i.total, i.amount)), 0)
          FROM \`${schema}\`.\`invoices\` i
          WHERE i.contract_id = ct.id AND i.status IN ('pending', 'overdue')
        ) AS open_amount
      FROM \`${schema}\`.\`contracts\` ct
      JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
      LEFT JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
      WHERE REPLACE(REPLACE(REPLACE(REPLACE(cl.cpf_cnpj, '.', ''), '-', ''), '/', ''), ' ', '') = ?
      ORDER BY ct.id ASC
    `,
      [digits],
    );
  }

  async findTitularPublic(providerSlug: string, contractId: number) {
    const schema = `provix_isp_${providerSlug}`;
    const [row] = await this.dataSource.query(
      `
      SELECT ct.id AS contract_id, cl.id AS client_id, cl.name AS client_name, cl.cpf_cnpj
      FROM \`${schema}\`.\`contracts\` ct
      JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
      WHERE ct.id = ?
      LIMIT 1
    `,
      [contractId],
    );
    if (!row) throw new NotFoundException('Contrato não encontrado');
    return row;
  }

  /**
   * Falha em radacct/pppoe_sessions nao pode derrubar a API publica.
   * is_online=null sinaliza status indisponivel; o restante do contrato segue.
   */
  private async attachOnlineFlagsSafe(
    providerSlug: string,
    schema: string,
    rows: any[],
  ): Promise<any[]> {
    try {
      return await this.attachOnlineFlags(providerSlug, schema, rows);
    } catch (err: any) {
      this.logger.warn(
        `attachOnlineFlags falhou slug=${providerSlug}: ${err?.message || err}`,
      );
      return rows.map((row) => {
        row.is_online = null;
        return row;
      });
    }
  }

  async create(providerSlug: string, dto: CreateContractDto, userId?: string) {
    const schema = `provix_isp_${providerSlug}`;
    let id: number;

    dto.pppoeUsername = normalizePppoeCredential(dto.pppoeUsername) || undefined;
    dto.pppoePassword = normalizePppoeCredential(dto.pppoePassword) || undefined;
    const portalPassword = typeof dto.portalPassword === 'string' ? dto.portalPassword.trim() : '';
    if (portalPassword && portalPassword.length < 6) {
      throw new BadRequestException('Senha da central deve ter no minimo 6 caracteres');
    }

    this.validateDiciAccessFields(dto.accessMedium, dto.accessTechnology);
    await assertAllowedDueDay(this.dataSource, schema, dto.dueDay);
    await this.assertUniquePppoeUsername(providerSlug, dto.pppoeUsername);

    let gateway = dto.gateway || null;
    let paymentAccountId: number | null = null;

    if (dto.paymentAccountId != null) {
      const resolved = await assertActivePaymentAccountForContract(
        this.dataSource,
        providerSlug,
        dto.paymentAccountId,
      );
      gateway = resolved.gateway;
      paymentAccountId = resolved.accountId;
    } else if (!gateway) {
      const configured = await this.gatewaysService.getConfigured(providerSlug);
      if (configured.length === 1) {
        gateway = configured[0].value;
      }
    }

    try {
      const result = await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`contracts\` (type, client_id, service_plan_id, pop_id, nas_id, pppoe_username, pppoe_password, mac_address, price, portador, gateway, payment_account_id, payment_method, payment_type, due_day, start_date, end_date, installation_address, install_address_street, install_address_number, install_address_complement, install_address_neighborhood, install_address_city, install_address_state, install_address_ibge_code, install_address_zone, install_address_zip, install_address_lat, install_address_lng, install_address_same_as_client, billing_address, notes, access_medium, access_technology, skip_auto_billing, status, status_changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'inactive', NOW())`,
        [
          dto.type,
          dto.clientId,
          dto.servicePlanId,
          dto.popId || null,
          dto.nasId || null,
          normalizePppoeCredential(dto.pppoeUsername),
          normalizePppoeCredential(dto.pppoePassword),
          this.normalizeMacAddressOrThrow(dto.macAddress),
          dto.price,
          dto.portador || null,
          gateway,
          paymentAccountId,
          dto.paymentMethod,
          dto.paymentType || dto.paymentMethod,
          dto.dueDay,
          dto.startDate,
          dto.endDate || null,
          dto.installationAddress || null,
          ...this.installAddressCreateValues(dto),
          dto.billingAddress || null,
          dto.notes || null,
          dto.accessMedium || null,
          dto.accessTechnology || null,
          dto.skipAutoBilling ? 1 : 0,
        ]
      );
      id = result.insertId;
    } catch (error: any) {
      if (error.errno === 1062) throw new ConflictException('Contrato duplicado.');
      throw error;
    }

    // Comodato
    if (dto.type === 'residencial_comodato' && dto.comodato) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`comodatos\` (contract_id, client_id, equipment_type, brand, model, serial_number, mac_address, delivered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, dto.clientId, dto.comodato.equipmentType, dto.comodato.brand || null, dto.comodato.model || null, dto.comodato.serialNumber || null, dto.comodato.macAddress || null, dto.comodato.deliveredAt || null]
      );
    }

    // Mikrotik / RADIUS integration
    if (dto.pppoeUsername && dto.pppoePassword) {
      try {
        const nas = await this.getNasForContract(providerSlug, { nas_id: dto.nasId, pop_id: dto.popId });
        if (nas) {
          await this.persistResolvedNas(providerSlug, id, nas);
        }
        if (nas && nas.type === 'mikrotik_api' && nas.password_encrypted) {
          const password = this.decryptPassword(nas.password_encrypted);
          const { profile, rateLimit } = await this.getPlanMikrotikInfo(providerSlug, dto.servicePlanId);
          await this.mikrotikService.syncPppoeSecret(
            nas.host,
            nas.port,
            nas.username,
            password,
            dto.pppoeUsername,
            dto.pppoePassword,
            profile,
            rateLimit,
            false,
            mikrotikVpnOptionsFromNas(nas),
            undefined,
          );
          await this.dataSource.query(
            `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 1, mikrotik_sync_error = NULL WHERE id = ?`,
            [id],
          );
        } else if (nas && nas.type === 'radius_nas') {
          // RADIUS nao tem "criado desabilitado" — credencial so e escrita na ativacao
          await this.dataSource.query(
            `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = NULL WHERE id = ?`,
            [id],
          );
        }
      } catch (e: any) {
        await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [e.message, id]);
      }
    }

    // Auto-generate service order
    let osId = null;
    try {
      const os = await this.serviceOrdersService.create(providerSlug, {
        contractId: id,
        clientId: dto.clientId,
        type: 'instalacao',
        priority: 'normal',
        technicianId: dto.technicianId,
        technicianName: dto.technicianName,
        scheduledAt: dto.scheduledAt,
        notes: dto.osNotes,
      });
      osId = os.id;
    } catch (e) {}

    if (dto.generateInstallationOccurrence === true) {
      try {
        const contractRow = await this.findOne(providerSlug, id);
        await this.occurrencesService.create(providerSlug, id, {
          type: 'presential',
          title: `Instalacao — ${contractRow.client_name}`,
          description:
            'Ocorrencia de instalacao gerada automaticamente no cadastro do cliente. Abrir OS para apontar o tecnico responsavel e agendar a instalacao.',
        }, userId);
      } catch (e: any) {
        console.error(`Erro ao gerar ocorrencia de instalacao: ${e.message}`);
      }
    }

    const contract = await this.findOne(providerSlug, id);

    if (portalPassword.length >= 6) {
      const hash = await bcrypt.hash(portalPassword, 10);
      await this.dataSource.query(
        `
        UPDATE \`${schema}\`.\`contracts\`
        SET portal_password_hash = ?, updated_at = NOW()
        WHERE id = ?
           OR (client_id = ? AND status != 'cancelled' AND deleted_at IS NULL)
      `,
        [hash, id, dto.clientId],
      );
      try {
        await this.activityLogsService.log(providerSlug, {
          clientId: dto.clientId,
          contractId: id,
          application: 'provix',
          userId,
          relatedObject: `Contrato #${id}`,
          action: 'Senha da central definida no cadastro',
        });
      } catch (logError: any) {
        this.logger.warn(
          `Falha ao registrar senha da central no historico: ${logError?.message || logError}`,
        );
      }
    }

    return { ...contract, osId };
  }

  async update(providerSlug: string, id: number, dto: UpdateContractDto, logContext?: LogContext) {
    const schema = `provix_isp_${providerSlug}`;
    const contract = await this.findOne(providerSlug, id);

    if (dto.accessMedium !== undefined || dto.accessTechnology !== undefined) {
      const nextMedium = dto.accessMedium !== undefined ? dto.accessMedium : contract.access_medium;
      const nextTechnology =
        dto.accessTechnology !== undefined ? dto.accessTechnology : contract.access_technology;
      this.validateDiciAccessFields(nextMedium || undefined, nextTechnology || undefined);
    }
    if (dto.dueDay !== undefined && Number(dto.dueDay) !== Number(contract.due_day)) {
      await assertAllowedDueDay(this.dataSource, schema, dto.dueDay);
    }
    if (dto.pppoeUsername !== undefined) {
      dto.pppoeUsername = normalizePppoeCredential(dto.pppoeUsername) || undefined;
    }
    if (dto.pppoePassword !== undefined) {
      dto.pppoePassword = normalizePppoeCredential(dto.pppoePassword) || undefined;
    }
    if (
      dto.pppoeUsername !== undefined &&
      String(dto.pppoeUsername || '').trim() &&
      String(dto.pppoeUsername).trim() !== String(contract.pppoe_username || '').trim()
    ) {
      await this.assertUniquePppoeUsername(providerSlug, dto.pppoeUsername, id);
    }

    const fields: string[] = [];
    const values: any[] = [];
    if (dto.type !== undefined) { fields.push('type = ?'); values.push(dto.type); }
    if (dto.price !== undefined) { fields.push('price = ?'); values.push(dto.price); }
    if (dto.dueDay !== undefined) { fields.push('due_day = ?'); values.push(dto.dueDay); }
    if (dto.startDate !== undefined) {
      if (!dto.startDate) {
        throw new BadRequestException('Data de inicio e obrigatoria');
      }
      fields.push('start_date = ?');
      values.push(dto.startDate);
    }
    if (dto.endDate !== undefined) { fields.push('end_date = ?'); values.push(dto.endDate || null); }
    if (dto.macAddress !== undefined) {
      fields.push('mac_address = ?');
      values.push(this.normalizeMacAddressOrThrow(dto.macAddress));
    }
    if (dto.ipAddress !== undefined) { fields.push('ip_address = ?'); values.push(dto.ipAddress || null); }
    if (dto.pppoeUsername !== undefined) { fields.push('pppoe_username = ?'); values.push(dto.pppoeUsername || null); }
    if (dto.pppoePassword !== undefined) { fields.push('pppoe_password = ?'); values.push(dto.pppoePassword || null); }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }
    if (dto.deviceType !== undefined) { fields.push('device_type = ?'); values.push(dto.deviceType || null); }
    if (dto.deviceAccessPort !== undefined) { fields.push('device_access_port = ?'); values.push(dto.deviceAccessPort); }
    if (dto.popId !== undefined) { fields.push('pop_id = ?'); values.push(dto.popId || null); }
    if (dto.nasId !== undefined) { fields.push('nas_id = ?'); values.push(dto.nasId || null); }
    if (dto.paymentAccountId !== undefined) {
      const resolved = await assertActivePaymentAccountForContract(
        this.dataSource,
        providerSlug,
        dto.paymentAccountId,
      );
      fields.push('payment_account_id = ?', 'gateway = ?');
      values.push(resolved.accountId, resolved.gateway);
    } else if (dto.gateway !== undefined) {
      fields.push('gateway = ?');
      values.push(dto.gateway || null);
    }
    if (dto.paymentType !== undefined) {
      fields.push('payment_type = ?');
      values.push(dto.paymentType || null);
      fields.push('payment_method = ?');
      values.push(dto.paymentType || null);
    }
    if (dto.status) {
      fields.push('status = ?');
      values.push(dto.status);
      if (dto.status !== contract.status) {
        fields.push('status_changed_at = NOW()');
      }
    }
    if (dto.accessMedium !== undefined) { fields.push('access_medium = ?'); values.push(dto.accessMedium || null); }
    if (dto.accessTechnology !== undefined) { fields.push('access_technology = ?'); values.push(dto.accessTechnology || null); }
    if (dto.skipAutoBilling !== undefined) {
      fields.push('skip_auto_billing = ?');
      values.push(dto.skipAutoBilling ? 1 : 0);
    }
    this.applyInstallAddressUpdate(dto, fields, values);
    if (fields.length > 0) { values.push(id); await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET ${fields.join(', ')} WHERE id = ?`, values); }

    if (dto.pppoeUsername !== undefined && dto.pppoeUsername !== contract.pppoe_username) {
      await this.activityLogsService.log(providerSlug, {
        clientId: contract.client_id,
        contractId: id,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: `Contrato #${String(id).slice(0, 8)}`,
        action: `Login PPPoE alterado para: ${dto.pppoeUsername}`,
        ipAddress: logContext?.ipAddress,
      });
    }

    return this.findOne(providerSlug, id);
  }

  async suspendContract(
    providerSlug: string,
    contractId: number | string,
    logContext?: LogContext,
    options?: { cascadeUnified?: boolean; skipUnifiedCascade?: boolean },
  ) {
    const schema = `provix_isp_${providerSlug}`;
    const contract = await this.findOne(providerSlug, contractId);
    if (contract.status !== 'active') {
      throw new BadRequestException('Contrato não encontrado ou não está ativo');
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET status = 'suspended', updated_at = NOW(), status_changed_at = NOW() WHERE id = ?`,
      [contractId],
    );

    let mikrotikWarning: string | undefined;
    try {
      const nas = await this.getNasForContract(providerSlug, contract);

      if (nas?.type === 'radius_nas') {
        const result = await this.applyRadius(providerSlug, contract, async (radiusNas, radiusSecret) => {
          await this.radiusService.setRadiusSuspendedState(
            providerSlug,
            contract.pppoe_username,
            true,
            undefined,
            undefined,
            this.resolveRadiusBloqueioCidr(radiusNas),
            String(radiusNas.host || ''),
          );
          const activeSession = await this.radiusService.getActiveSessionForDisconnect(
            providerSlug,
            contract.pppoe_username,
            radiusNas.host,
          );
          const coaHost = String(radiusNas.radius_incoming_host || radiusNas.host || '').trim();
          await this.radiusService.sendDisconnectRequest(
            coaHost,
            radiusSecret,
            contract.pppoe_username,
            providerSlug,
            {
              acctSessionId: activeSession?.acctsessionid,
              nasIpAddress: activeSession?.nasipaddress || radiusNas.host,
            },
            await this.getProviderCoaPort(providerSlug),
          );
        });
        if (!result.applied) {
          mikrotikWarning = result.warning;
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [result.warning, contractId]);
        } else {
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = NULL WHERE id = ?`, [contractId]);
        }
      } else {
        const result = await this.applyMikrotik(providerSlug, contract, async (mkNas, password) => {
          const vpnOpts = mikrotikVpnOptionsFromNas(mkNas);
          await this.mikrotikService.ensureSuspensionSetup(mkNas.host, mkNas.port, mkNas.username, password, vpnOpts);
          await this.mikrotikService.changePppoeProfile(
            mkNas.host,
            mkNas.port,
            mkNas.username,
            password,
            contract.pppoe_username,
            MIKROTIK_SUSPENDED_PROFILE,
            undefined,
            vpnOpts,
          );
          await this.mikrotikService.terminateSession(
            mkNas.host,
            mkNas.port,
            mkNas.username,
            password,
            contract.pppoe_username,
            vpnOpts,
          );
        });
        if (!result.applied) {
          mikrotikWarning = result.warning;
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [result.warning, contractId]);
        } else {
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = NULL WHERE id = ?`, [contractId]);
          try {
            const mkNas = await this.getNasForContract(providerSlug, contract);
            if (mkNas?.password_encrypted) {
              const password = this.decryptPassword(mkNas.password_encrypted);
              await this.pppoeService.recordSuspensionSession(
                providerSlug,
                contractId,
                contract.pppoe_username,
                { id: mkNas.id, host: mkNas.host, port: mkNas.port, username: mkNas.username, connection_type: mkNas.connection_type, vpn_tunnel_ip: mkNas.vpn_tunnel_ip },
                password,
              );
            }
          } catch (logErr: any) {
            console.error('[Suspensão] Erro ao registrar log PPPoE:', logErr.message);
          }
        }
      }
    } catch (e: any) {
      mikrotikWarning = e.message;
      await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [e.message, contractId]);
    }

    try {
      await this.activityLogsService.log(providerSlug, {
        clientId: contract.client_id,
        contractId,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
        action:
          logContext?.action ||
          'Contrato suspenso — profile PPPoE alterado para suspenso no Mikrotik',
        ipAddress: logContext?.ipAddress,
      });
    } catch (logError: any) {
      console.error('[ActivityLog] Falha ao registrar log de auditoria:', logError?.message);
    }

    const updated = await this.findOne(providerSlug, contractId);
    const result = {
      message: mikrotikWarning
        ? 'Contrato suspenso no sistema, mas houve problema no Mikrotik'
        : 'Contrato suspenso com sucesso',
      status: 'suspended',
      mikrotikWarning,
      ...updated,
    };

    if (!options?.skipUnifiedCascade) {
      await this.suspendUnifiedPeers(providerSlug, contractId, logContext);
    }

    return result;
  }

  /**
   * Reaplica profile `suspenso` no Mikrotik para contrato ja marcado como suspenso.
   * Nao altera o status no banco.
   */
  async enforceMikrotikSuspension(
    providerSlug: string,
    contractId: number | string,
    logContext?: LogContext,
  ): Promise<{ reblocked: boolean; mikrotikWarning?: string }> {
    const contract = await this.findOne(providerSlug, contractId);
    if (contract.status !== 'suspended' || !contract.pppoe_username) {
      return { reblocked: false };
    }

    const result = await this.applyMikrotik(providerSlug, contract, async (mkNas, password) => {
      await this.mikrotikService.changePppoeProfile(
        mkNas.host,
        mkNas.port,
        mkNas.username,
        password,
        contract.pppoe_username,
        MIKROTIK_SUSPENDED_PROFILE,
        undefined,
        mikrotikVpnOptionsFromNas(mkNas),
      );
      await this.mikrotikService.terminateSession(
        mkNas.host,
        mkNas.port,
        mkNas.username,
        password,
        contract.pppoe_username,
        mikrotikVpnOptionsFromNas(mkNas),
      );
    });

    if (!result.applied) {
      return { reblocked: false, mikrotikWarning: result.warning };
    }

    this.logger.log(
      `${providerSlug}: contrato ${contractId} — profile suspenso reaplicado no Mikrotik`,
    );
    try {
      await this.activityLogsService.log(providerSlug, {
        clientId: contract.client_id,
        contractId,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName || 'Sistema',
        relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
        action:
          logContext?.action ||
          'Bloqueio reaplicado no Mikrotik — contrato ja estava suspenso no sistema',
        ipAddress: logContext?.ipAddress,
      });
    } catch (logError: any) {
      console.error('[ActivityLog] Falha ao registrar reaplicacao de suspensao:', logError?.message);
    }

    return { reblocked: true, mikrotikWarning: result.warning };
  }

  private async suspendUnifiedPeers(
    providerSlug: string,
    contractId: number | string,
    logContext?: LogContext,
  ) {
    const group = await getUnifiedBillingGroup(this.dataSource, providerSlug, contractId);
    if (!group || group.members.length < 2) return;

    for (const member of group.members) {
      if (Number(member.id) === Number(contractId)) continue;
      if (member.status !== 'active') continue;
      try {
        await this.suspendContract(
          providerSlug,
          member.id,
          {
            ...logContext,
            action:
              logContext?.action ||
              `Contrato suspenso com a cobranca unificada do contrato #${group.parentId}`,
          },
          { skipUnifiedCascade: true },
        );
      } catch (err: any) {
        this.logger.error(
          `${providerSlug}: falha ao suspender ponto unificado ${member.id}: ${err?.message || err}`,
        );
      }
    }
  }

  /**
   * Apos pagamento/baixa: se contrato suspenso e nao restar fatura vencida em aberto,
   * reativa PPPoE. Usado por baixa manual e payInvoice.
   */
  async reactivateIfNoOverdueDebt(
    providerSlug: string,
    contractId: number | string,
    logContext?: LogContext,
  ): Promise<{ released: boolean; mikrotikWarning?: string }> {
    const schema = `provix_isp_${providerSlug}`;
    const group = await getUnifiedBillingGroup(this.dataSource, providerSlug, contractId);
    const billingContractId = group?.parentId ?? Number(contractId);
    const memberIds = group?.members?.length
      ? group.members.map((m) => Number(m.id))
      : [Number(contractId)];

    const [overdue] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS cnt
      FROM \`${schema}\`.\`invoices\`
      WHERE contract_id = ?
        AND status IN ('pending', 'overdue', 'open')
        AND (status = 'overdue' OR due_date < CURDATE())
    `,
      [billingContractId],
    );
    if (Number(overdue?.cnt || 0) > 0) {
      return { released: false };
    }

    let released = false;
    let mikrotikWarning: string | undefined;
    for (const memberId of memberIds) {
      const [row] = await this.dataSource.query(
        `SELECT id, status FROM \`${schema}\`.\`contracts\` WHERE id = ? LIMIT 1`,
        [memberId],
      );
      if (!row || row.status !== 'suspended') continue;
      const result = await this.reactivateContract(providerSlug, memberId, {
        ...logContext,
        action:
          logContext?.action ||
          'Contrato reativado apos quitacao das faturas em atraso — perfil PPPoE restaurado no Mikrotik',
      });
      released = true;
      if (result?.mikrotikWarning) mikrotikWarning = result.mikrotikWarning;
    }

    return { released, mikrotikWarning };
  }

  async reactivateContract(providerSlug: string, contractId: number | string, logContext?: LogContext) {
    const schema = `provix_isp_${providerSlug}`;
    const contract = await this.findOne(providerSlug, contractId);
    if (contract.status !== 'suspended') {
      throw new BadRequestException('Contrato não encontrado ou não está suspenso');
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET status = 'active', updated_at = NOW(), status_changed_at = NOW() WHERE id = ?`,
      [contractId],
    );

    let mikrotikWarning: string | undefined;
    try {
      const nas = await this.getNasForContract(providerSlug, contract);

      if (nas?.type === 'radius_nas') {
        const { downloadMbps, uploadMbps } = await this.getPlanBandwidth(
          providerSlug,
          contract.service_plan_id,
        );
        const result = await this.applyRadius(providerSlug, contract, async (radiusNas, radiusSecret) => {
          await this.radiusService.setRadiusSuspendedState(
            providerSlug,
            contract.pppoe_username,
            false,
            downloadMbps,
            uploadMbps,
          );
          const activeSession = await this.radiusService.getActiveSessionForDisconnect(
            providerSlug,
            contract.pppoe_username,
            radiusNas.host,
          );
          const coaHost = String(radiusNas.radius_incoming_host || radiusNas.host || '').trim();
          await this.radiusService.sendDisconnectRequest(
            coaHost,
            radiusSecret,
            contract.pppoe_username,
            providerSlug,
            {
              acctSessionId: activeSession?.acctsessionid,
              nasIpAddress: activeSession?.nasipaddress || radiusNas.host,
            },
            await this.getProviderCoaPort(providerSlug),
          );
        });
        if (!result.applied) {
          mikrotikWarning = result.warning;
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [result.warning, contractId]);
        } else {
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = NULL WHERE id = ?`, [contractId]);
        }
      } else {
        const { profile, rateLimit } = await this.getPlanMikrotikInfo(providerSlug, contract.service_plan_id);
        let sessionCleared = false;
        const result = await this.applyMikrotik(providerSlug, contract, async (mkNas, password) => {
          const vpnOpts = mikrotikVpnOptionsFromNas(mkNas);
          try {
            if (contract.pppoe_password) {
              // Mesma gravacao do botao Sincronizar: senha, profile do plano,
              // secret habilitado e remote-address limpo quando nao ha IP fixo.
              // So trocar o profile deixa o cliente no secret desabilitado ou
              // preso num remote-address de bloqueio, e a sessao antiga continua
              // valendo ate alguem sincronizar.
              await this.mikrotikService.syncPppoeSecret(
                mkNas.host,
                mkNas.port,
                mkNas.username,
                password,
                contract.pppoe_username,
                contract.pppoe_password,
                profile,
                rateLimit,
                true,
                vpnOpts,
                contract.ip_address?.trim() || '',
              );
              const release = await this.mikrotikService.dropBlockingSession(
                mkNas.host,
                mkNas.port,
                mkNas.username,
                password,
                contract.pppoe_username,
                vpnOpts,
              );
              sessionCleared = release.cleared;
            } else {
              const release = await this.mikrotikService.reactivatePppoeSecret(
                mkNas.host,
                mkNas.port,
                mkNas.username,
                password,
                contract.pppoe_username,
                profile,
                rateLimit,
                vpnOpts,
              );
              sessionCleared = release.cleared;
            }
          } catch (err: any) {
            const msg = String(err?.message || '');
            if (!msg.includes("nao encontrado no Mikrotik")) {
              throw err;
            }
            // Secret sumiu: recria como na ativacao, senao o contrato fica active sem PPPoE.
            await this.mikrotikService.syncPppoeSecret(
              mkNas.host,
              mkNas.port,
              mkNas.username,
              password,
              contract.pppoe_username,
              contract.pppoe_password,
              profile,
              rateLimit,
              true,
              vpnOpts,
              this.contractRemoteAddressParam(contract.ip_address),
            );
            const release = await this.mikrotikService.dropBlockingSession(
              mkNas.host,
              mkNas.port,
              mkNas.username,
              password,
              contract.pppoe_username,
              vpnOpts,
            );
            sessionCleared = release.cleared;
          }
        });
        if (!result.applied) {
          mikrotikWarning = result.warning;
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [result.warning, contractId]);
        } else if (!sessionCleared) {
          mikrotikWarning = 'Contrato ativo, mas a sessao PPPoE ainda esta no IP de bloqueio. Nova tentativa em ate 1 minuto.';
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [mikrotikWarning, contractId]);
          this.logger.warn(
            `${providerSlug}: contrato ${contractId} reativado com sessao ainda no IP de bloqueio`,
          );
        } else {
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = NULL WHERE id = ?`, [contractId]);
          try {
            await this.pppoeService.recordReactivationSession(providerSlug, contractId);
          } catch (logErr: any) {
            console.error('[Reativação] Erro ao registrar log PPPoE:', logErr.message);
          }
        }
      }
    } catch (e: any) {
      mikrotikWarning = e.message;
      await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [e.message, contractId]);
    }

    try {
      await this.activityLogsService.log(providerSlug, {
        clientId: contract.client_id,
        contractId,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
        action: logContext?.action || 'Contrato reativado',
        ipAddress: logContext?.ipAddress,
      });
    } catch (logError: any) {
      console.error('[ActivityLog] Falha ao registrar log de auditoria:', logError?.message);
    }

    const updated = await this.findOne(providerSlug, contractId);
    return {
      message: mikrotikWarning
        ? 'Contrato reativado no sistema, mas houve problema no Mikrotik'
        : 'Contrato reativado com sucesso',
      status: 'active',
      mikrotikWarning,
      ...updated,
    };
  }

  private async generateAutoBoletoIfConfigured(
    providerSlug: string,
    contractId: number | string,
    userId?: string,
  ) {
    const schema = `provix_isp_${providerSlug}`;

    if (userId) {
      const [user] = await this.dataSource.query(
        `SELECT role FROM \`${schema}\`.isp_users WHERE id = ? AND is_active = 1`,
        [userId],
      );
      if (!user || !['admin', 'financial'].includes(user.role)) return;
    }

    const [contract] = await this.dataSource.query(
      `
      SELECT ct.id, ct.client_id, ct.due_day, ct.gateway, ct.payment_account_id,
             ct.skip_auto_billing, ct.unified_billing_parent_id, ct.price,
             sp.price AS amount, sp.name AS plan_name
      FROM \`${schema}\`.contracts ct
      JOIN \`${schema}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    if (!contract) return;

    if (contract.skip_auto_billing) {
      this.logger.log(
        `Contrato ${contract.id}: skip_auto_billing ativo, pulando geracao automatica de boleto`,
      );
      return;
    }

    if (contract.unified_billing_parent_id) {
      this.logger.log(
        `Contrato ${contract.id}: cobranca unificada no contrato ${contract.unified_billing_parent_id}, pulando geracao propria`,
      );
      return;
    }

    let resolved;
    try {
      resolved = await resolvePaymentAccount(
        this.dataSource,
        providerSlug,
        contract.payment_account_id,
        contract.gateway,
      );
    } catch {
      return;
    }

    const [gatewayConfig] = await this.dataSource.query(
      `
      SELECT id, gateway, auto_boleto, auto_boleto_months, active
      FROM \`${schema}\`.gateway_configs
      WHERE id = ?
      LIMIT 1
    `,
      [resolved.accountId],
    );

    if (!gatewayConfig?.auto_boleto) return;

    try {
      await assertSingleActiveAccountOrThrow(
        this.dataSource,
        providerSlug,
        resolved.gateway,
        contract.payment_account_id,
      );
      await assertPaymentAccountActive(this.dataSource, providerSlug, resolved.accountId);
    } catch {
      return;
    }

    const months = gatewayConfig.auto_boleto_months === 12 ? 12 : 6;
    const group = await getUnifiedBillingGroup(this.dataSource, providerSlug, contractId);
    const amount =
      group && group.members.length > 1
        ? group.totalContractPrice
        : parseFloat(contract.amount || contract.price || 0);

    for (let i = 0; i < months; i++) {
      const dueDate = this.carneService.addDueMonths(new Date(), i, contract.due_day || 10);
      const dueDateStr = this.formatDateISO(dueDate);
      const refMonth = `${dueDate.getFullYear()}-${String(dueDate.getMonth() + 1).padStart(2, '0')}`;

      try {
        const result = await this.dataSource.query(
          `
          INSERT INTO \`${schema}\`.invoices
            (contract_id, client_id, reference_month, amount, discount, fine, interest,
             total, status, due_date, gateway, payment_account_id)
          VALUES (?, ?, ?, ?, 0, 0, 0, ?, 'pending', ?, ?, ?)
        `,
          [
            contractId,
            contract.client_id,
            refMonth,
            amount,
            amount,
            dueDateStr,
            resolved.gateway,
            resolved.accountId,
          ],
        );
        const invoiceId = result.insertId;

        if (resolved.gateway === 'asaas') {
          await this.asaasService.generateBoleto(providerSlug, invoiceId, resolved.accountId);
        } else if (resolved.gateway === 'efi') {
          await this.efiService.generateBoleto(providerSlug, invoiceId, resolved.accountId);
        } else if (resolved.gateway === 'lytex') {
          await this.lytexService.generateBoleto(providerSlug, invoiceId, resolved.accountId);
        } else if (resolved.gateway === 'sicredi') {
          await this.sicrediService.emitirBoleto(providerSlug, String(invoiceId), resolved.accountId);
        }
      } catch {
        // Erro em uma fatura nao interrompe as demais
      }
    }
  }

  async syncMikrotik(providerSlug: string, id: number) {
    try {
      const contract = await this.findOne(providerSlug, id);
      const schema = `provix_isp_${providerSlug}`;

      if (!contract.pppoe_username?.trim() || !contract.pppoe_password) {
        throw new BadRequestException('Contrato sem login ou senha PPPoE configurados');
      }

      const nas = await this.getNasForContract(providerSlug, contract);

      if (nas?.type === 'radius_nas') {
        const { downloadMbps, uploadMbps } = await this.getPlanBandwidth(
          providerSlug,
          contract.service_plan_id,
        );
        const result = await this.applyRadius(providerSlug, contract, async (radiusNas, radiusSecret) => {
          await this.radiusService.updateRadiusBandwidth(
            providerSlug,
            contract.pppoe_username,
            downloadMbps,
            uploadMbps,
          );
          const activeSession = await this.radiusService.getActiveSessionForDisconnect(
            providerSlug,
            contract.pppoe_username,
            radiusNas.host,
          );
          const coaHost = String(radiusNas.radius_incoming_host || radiusNas.host || '').trim();
          await this.radiusService.sendDisconnectRequest(
            coaHost,
            radiusSecret,
            contract.pppoe_username,
            providerSlug,
            {
              acctSessionId: activeSession?.acctsessionid,
              nasIpAddress: activeSession?.nasipaddress || radiusNas.host,
            },
            await this.getProviderCoaPort(providerSlug),
          );
        });

        if (!result.applied) {
          await this.dataSource.query(
            `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`,
            [result.warning, id],
          );
          return { message: result.warning, synced: false };
        }

        await this.dataSource.query(
          `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 1, mikrotik_sync_error = NULL WHERE id = ?`,
          [id],
        );
        return { message: 'RADIUS sincronizado com sucesso', synced: true };
      }

      const result = await this.syncPppoeSecretForContract(providerSlug, contract, {
        enable: contract.status !== 'cancelled' && contract.status !== 'inactive',
      });

      if (!result.applied) {
        await this.dataSource.query(
          `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`,
          [result.warning, id],
        );
        return { message: result.warning, synced: false };
      }

      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 1, mikrotik_sync_error = NULL WHERE id = ?`,
        [id],
      );
      return { message: 'Mikrotik sincronizado com sucesso', synced: true };
    } catch (e: any) {
      if (e instanceof BadRequestException) {
        throw e;
      }
      throw new BadRequestException(e?.message || 'Erro ao sincronizar Mikrotik');
    }
  }

  /** inactive → active: cria/habilita secret PPPoE no Mikrotik (ou credencial RADIUS). */
  private async activateFromInactive(
    providerSlug: string,
    id: number,
    contract: any,
    logContext?: LogContext,
  ): Promise<{ mikrotikWarning?: string }> {
    const schema = `provix_isp_${providerSlug}`;
    let mikrotikWarning: string | undefined;

    if (contract.pppoe_username?.trim() && contract.pppoe_password) {
      try {
        const nas = await this.getNasForContract(providerSlug, { ...contract, id });

        if (nas?.type === 'radius_nas') {
          const { downloadMbps, uploadMbps } = await this.getPlanBandwidth(
            providerSlug,
            contract.service_plan_id,
          );
          const result = await this.applyRadius(
            providerSlug,
            { ...contract, id },
            async (_radiusNas, _radiusSecret) => {
              await this.radiusService.syncRadiusCredential(
                providerSlug,
                nas.host,
                contract.pppoe_username,
                contract.pppoe_password,
                downloadMbps,
                uploadMbps,
              );
            },
          );
          if (!result.applied) {
            mikrotikWarning = result.warning;
            await this.dataSource.query(
              `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ?, mikrotik_synced = 0 WHERE id = ?`,
              [result.warning, id],
            );
          } else {
            await this.dataSource.query(
              `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 1, mikrotik_sync_error = NULL WHERE id = ?`,
              [id],
            );
          }
        } else {
          const result = await this.syncPppoeSecretForContract(
            providerSlug,
            { ...contract, id },
            { enable: true },
          );
          if (!result.applied) {
            mikrotikWarning = result.warning;
            await this.dataSource.query(
              `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ?, mikrotik_synced = 0 WHERE id = ?`,
              [result.warning, id],
            );
          } else {
            await this.dataSource.query(
              `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 1, mikrotik_sync_error = NULL WHERE id = ?`,
              [id],
            );
            try {
              const mkNas = await this.getNasForContract(providerSlug, { ...contract, id });
              if (mkNas?.password_encrypted) {
                const password = this.decryptPassword(mkNas.password_encrypted);
                await this.mikrotikService.terminateSession(
                  mkNas.host,
                  mkNas.port,
                  mkNas.username,
                  password,
                  contract.pppoe_username,
                  mikrotikVpnOptionsFromNas(mkNas),
                );
              }
            } catch (termErr: any) {
              console.error(`[Ativacao] Erro ao derrubar sessao PPPoE: ${termErr.message}`);
            }
          }
        }
      } catch (e: any) {
        mikrotikWarning = e.message;
        await this.dataSource.query(
          `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ?, mikrotik_synced = 0 WHERE id = ?`,
          [e.message, id],
        );
      }
    } else if (contract.pppoe_username?.trim()) {
      mikrotikWarning = 'Contrato sem senha PPPoE — Mikrotik/RADIUS nao sincronizado';
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`,
        [mikrotikWarning, id],
      );
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET status = 'active', updated_at = NOW(), status_changed_at = NOW() WHERE id = ?`,
      [id],
    );

    await this.activityLogsService.log(providerSlug, {
      clientId: contract.client_id,
      contractId: id,
      application: 'provix',
      userId: logContext?.userId,
      userName: logContext?.userName,
      relatedObject: `Contrato #${String(id).slice(0, 8)}`,
      action: contract.pppoe_username
        ? `Contrato ativado — PPPoE: ${contract.pppoe_username}`
        : 'Contrato ativado',
      ipAddress: logContext?.ipAddress,
    });

    await this.generateAutoBoletoIfConfigured(providerSlug, id, logContext?.userId);
    try {
      const onu = await this.onuService.findByContract(providerSlug, id);
      if (onu && onu.template_id && onu.status !== 'provisioned') {
        await this.onuService.provision(providerSlug, id, onu.template_id, onu, logContext?.userId, logContext?.ipAddress);
      }
    } catch (e: any) {
      console.error(`Erro ao provisionar ONU contrato ${id}: ${e.message}`);
    }

    return { mikrotikWarning };
  }

  /** cancelled → inactive: operador ativa manualmente depois. */
  async restoreCancelledContract(providerSlug: string, contractId: number | string, logContext?: LogContext) {
    const contract = await this.findOne(providerSlug, contractId);
    if (contract.status !== 'cancelled') {
      throw new BadRequestException('Apenas contratos cancelados podem ser reativados');
    }

    const schema = `provix_isp_${providerSlug}`;
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET status = 'inactive', mikrotik_synced = 0, mikrotik_sync_error = NULL, updated_at = NOW(), status_changed_at = NOW() WHERE id = ?`,
      [contractId],
    );

    await this.activityLogsService.log(providerSlug, {
      clientId: contract.client_id,
      contractId,
      application: 'provix',
      userId: logContext?.userId,
      userName: logContext?.userName,
      relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
      action: 'Contrato reativado — status alterado para Inativo',
      ipAddress: logContext?.ipAddress,
    });

    const updated = await this.findOne(providerSlug, contractId);
    return {
      message: 'Contrato reativado como Inativo. Ative o contrato para habilitar o PPPoE.',
      status: 'inactive',
      ...updated,
    };
  }

  async updatePppoeCredentials(
    providerSlug: string,
    contractId: number | string,
    newUsername?: string,
    newPassword?: string,
    logContext?: LogContext,
  ) {
    const trimmedUser = normalizePppoeCredential(newUsername);
    const trimmedPass = normalizePppoeCredential(newPassword);
    if (!trimmedUser && !trimmedPass) {
      throw new BadRequestException('Informe login ou senha PPPoE');
    }

    const contract = await this.findOne(providerSlug, contractId);
    const oldUsername = contract.pppoe_username;
    const username = trimmedUser || oldUsername;
    const password = trimmedPass || contract.pppoe_password;

    if (!username) throw new BadRequestException('Contrato sem login PPPoE');
    if (!password) throw new BadRequestException('Informe a senha PPPoE');
    if (trimmedUser && trimmedUser !== oldUsername) {
      await this.assertUniquePppoeUsername(providerSlug, trimmedUser, Number(contractId));
    }

    const nas = await this.getNasForContract(providerSlug, contract);
    let boundMac: string | null = null;
    if (nas?.type === 'radius_nas' && oldUsername && oldUsername !== username) {
      try {
        boundMac = await this.radiusService.getBoundMac(providerSlug, oldUsername);
      } catch (e: any) {
        this.logger.error(
          `RADIUS: falha ao ler MAC do login antigo '${oldUsername}' (contrato ${contractId}): ${e?.message || e}`,
        );
      }
    }

    const schema = `provix_isp_${providerSlug}`;
    let mikrotikWarning: string | undefined;

    // RADIUS primeiro: se falhar, o contrato permanece com o login antigo
    // (evita Access-Reject por radcheck orfao no login novo).
    if (nas?.type === 'radius_nas') {
      try {
        await this.radiusService.renameRadiusUsername(
          providerSlug,
          oldUsername || username,
          username,
          password,
          boundMac,
        );
      } catch (e: any) {
        this.logger.error(
          `RADIUS SYNC FALHOU ao alterar login contrato=${contractId} ` +
            `'${oldUsername}' -> '${username}' (MAC=${boundMac || 'nenhum'}): ${e?.message || e}`,
        );
        throw new BadRequestException(e?.message || 'Erro ao sincronizar RADIUS');
      }
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET pppoe_username = ?, pppoe_password = ?, updated_at = NOW() WHERE id = ?`,
      [username, password, contractId],
    );

    if (nas?.type !== 'radius_nas' && oldUsername) {
      const result = await this.applyMikrotik(providerSlug, { ...contract, id: contractId }, async (mkNas, nasPass) => {
        await this.mikrotikService.updatePppoeCredentials(
          mkNas.host,
          mkNas.port,
          mkNas.username,
          nasPass,
          oldUsername,
          username,
          password,
          mikrotikVpnOptionsFromNas(mkNas),
        );
      });
      if (!result.applied) {
        mikrotikWarning = result.warning;
      }
    }

    const action = trimmedUser && trimmedUser !== oldUsername
      ? `Login PPPoE alterado de '${oldUsername}' para '${username}'`
      : `Senha PPPoE alterada para o usuario '${username}'`;

    await this.activityLogsService.log(providerSlug, {
      clientId: contract.client_id,
      contractId,
      application: 'provix',
      userId: logContext?.userId,
      userName: logContext?.userName,
      relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
      action,
      ipAddress: logContext?.ipAddress,
    });

    const updated = await this.findOne(providerSlug, contractId);
    return {
      message: mikrotikWarning
        ? `Credenciais atualizadas no sistema. Aviso Mikrotik: ${mikrotikWarning}`
        : 'Credenciais PPPoE atualizadas com sucesso',
      mikrotikWarning,
      ...updated,
    };
  }

  async setFixedIp(
    providerSlug: string,
    contractId: number | string,
    ipAddress: string | null,
    logContext?: LogContext,
  ) {
    const schema = `provix_isp_${providerSlug}`;
    const contract = await this.findOne(providerSlug, contractId);
    let ipToSave: string | null = null;

    if (ipAddress != null && String(ipAddress).trim() !== '') {
      if (!contract.nas_id) {
        throw new BadRequestException(
          'Contrato sem NAS associado, nao e possivel atribuir IP fixo',
        );
      }
      ipToSave = await this.nasService.assertIpAvailableOnNas(
        providerSlug,
        contract.nas_id,
        String(ipAddress),
        contractId,
      );
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET ip_address = ?, updated_at = NOW() WHERE id = ?`,
      [ipToSave, contractId],
    );

    let mikrotikWarning: string | undefined;
    if (contract.status === 'active') {
      const remoteAddress = ipToSave ?? '';
      const syncResult = await this.syncPppoeSecretForContract(
        providerSlug,
        {
          ...contract,
          id: contractId,
          ip_address: ipToSave,
        },
        { enable: true, remoteAddress },
      );
      if (!syncResult.applied) {
        mikrotikWarning = syncResult.warning;
        await this.dataSource.query(
          `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`,
          [syncResult.warning, contractId],
        );
      } else {
        await this.dataSource.query(
          `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 1, mikrotik_sync_error = NULL WHERE id = ?`,
          [contractId],
        );
      }
    }

    await this.activityLogsService.log(providerSlug, {
      clientId: contract.client_id,
      contractId,
      application: 'provix',
      userId: logContext?.userId,
      userName: logContext?.userName,
      relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
      action: ipToSave
        ? `IP fixo atribuido: ${ipToSave}`
        : 'IP fixo removido do contrato',
      ipAddress: logContext?.ipAddress,
    });

    const updated = await this.findOne(providerSlug, contractId);
    return {
      message: mikrotikWarning
        ? `IP fixo salvo, mas houve problema ao sincronizar Mikrotik: ${mikrotikWarning}`
        : ipToSave
          ? 'IP fixo atribuido com sucesso'
          : 'IP fixo removido com sucesso',
      mikrotikWarning,
      ...updated,
    };
  }

  private nullIfEmpty(value: unknown): string | null {
    if (value === undefined || value === null) return null;
    const s = String(value).trim();
    return s ? s : null;
  }

  private upperOrNull(value: unknown): string | null {
    return this.nullIfEmpty(value)?.toLocaleUpperCase('pt-BR') ?? null;
  }

  private installAddressCreateValues(dto: CreateContractDto): any[] {
    return [
      this.upperOrNull(dto.installAddressStreet),
      this.upperOrNull(dto.installAddressNumber),
      this.upperOrNull(dto.installAddressComplement),
      this.upperOrNull(dto.installAddressNeighborhood),
      this.upperOrNull(dto.installAddressCity),
      dto.installAddressState ? String(dto.installAddressState).toUpperCase() : null,
      this.nullIfEmpty(dto.installAddressIbgeCode),
      dto.installAddressZone || null,
      this.nullIfEmpty(dto.installAddressZip),
      dto.installAddressLat != null ? dto.installAddressLat : null,
      dto.installAddressLng != null ? dto.installAddressLng : null,
      dto.installAddressSameAsClient === false ? 0 : 1,
    ];
  }

  private applyInstallAddressUpdate(dto: UpdateContractDto, fields: string[], values: any[]) {
    if (dto.installAddressStreet !== undefined) {
      fields.push('install_address_street = ?');
      values.push(this.upperOrNull(dto.installAddressStreet));
    }
    if (dto.installAddressNumber !== undefined) {
      fields.push('install_address_number = ?');
      values.push(this.upperOrNull(dto.installAddressNumber));
    }
    if (dto.installAddressComplement !== undefined) {
      fields.push('install_address_complement = ?');
      values.push(this.upperOrNull(dto.installAddressComplement));
    }
    if (dto.installAddressNeighborhood !== undefined) {
      fields.push('install_address_neighborhood = ?');
      values.push(this.upperOrNull(dto.installAddressNeighborhood));
    }
    if (dto.installAddressCity !== undefined) {
      fields.push('install_address_city = ?');
      values.push(this.upperOrNull(dto.installAddressCity));
    }
    if (dto.installAddressState !== undefined) {
      fields.push('install_address_state = ?');
      values.push(dto.installAddressState ? String(dto.installAddressState).toUpperCase() : null);
    }
    if (dto.installAddressIbgeCode !== undefined) {
      fields.push('install_address_ibge_code = ?');
      values.push(this.nullIfEmpty(dto.installAddressIbgeCode));
    }
    if (dto.installAddressZone !== undefined) {
      fields.push('install_address_zone = ?');
      values.push(dto.installAddressZone || null);
    }
    if (dto.installAddressZip !== undefined) {
      fields.push('install_address_zip = ?');
      values.push(this.nullIfEmpty(dto.installAddressZip));
    }
    if (dto.installAddressLat !== undefined) {
      fields.push('install_address_lat = ?');
      values.push(dto.installAddressLat != null ? dto.installAddressLat : null);
    }
    if (dto.installAddressLng !== undefined) {
      fields.push('install_address_lng = ?');
      values.push(dto.installAddressLng != null ? dto.installAddressLng : null);
    }
    if (dto.installAddressSameAsClient !== undefined) {
      fields.push('install_address_same_as_client = ?');
      values.push(dto.installAddressSameAsClient ? 1 : 0);
    }
  }

  private formatCollectionField(value: unknown, fallback = 'nao informado'): string {
    const s = value != null ? String(value).trim() : '';
    return s || fallback;
  }

  private buildClientAddressLine(client: {
    address_street?: string | null;
    address_number?: string | null;
    address_neighborhood?: string | null;
    address_city?: string | null;
  }): string {
    const parts = [
      client.address_street,
      client.address_number,
      client.address_neighborhood,
      client.address_city,
    ]
      .map((p) => (p != null ? String(p).trim() : ''))
      .filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : 'Endereco do cliente nao cadastrado';
  }

  private buildCollectionEquipmentLines(
    items: Array<{
      product_name: string;
      tombamento_code: string;
      serial_number: string | null;
      install_latitude: string | null;
      install_longitude: string | null;
    }>,
  ): string[] {
    return items.map((item) => {
      const product = this.formatCollectionField(item.product_name);
      const tombamento = this.formatCollectionField(item.tombamento_code);
      const serial = item.serial_number?.trim() ? item.serial_number.trim() : 'nao informado';
      let line = `- ${product} | Tombamento: ${tombamento} | Serie: ${serial}`;
      const lat = item.install_latitude?.trim() || '';
      const lng = item.install_longitude?.trim() || '';
      if (lat && lng) {
        line += ` | Geo: https://www.google.com/maps?q=${lat},${lng}`;
      }
      return line;
    });
  }

  private buildCollectionDescription(
    items: Array<{
      product_name: string;
      tombamento_code: string;
      serial_number: string | null;
      install_latitude: string | null;
      install_longitude: string | null;
    }>,
    clientAddress: string,
    installationAddress: string | null,
  ): string {
    const lines = [
      'Contrato cancelado. Equipamentos de comodato pendentes de recolhimento:',
      '',
      'Equipamentos:',
      ...this.buildCollectionEquipmentLines(items),
      '',
      `Endereco do cliente: ${clientAddress}`,
    ];
    const installAddr = installationAddress?.trim();
    lines.push(
      installAddr
        ? `Endereco de instalacao: ${installAddr}`
        : 'Endereco de instalacao: nao informado',
    );
    return lines.join('\n');
  }

  private buildCollectionComplaint(
    items: Array<{
      product_name: string;
      tombamento_code: string;
      serial_number: string | null;
      install_latitude: string | null;
      install_longitude: string | null;
    }>,
  ): string {
    return ['Recolhimento automatico — contrato cancelado.', ...this.buildCollectionEquipmentLines(items)].join(
      '\n',
    );
  }

  private async createCollectionOccurrenceOnCancel(
    providerSlug: string,
    contractId: number,
    contract: any,
    logContext?: LogContext,
  ): Promise<void> {
    const schema = `provix_isp_${providerSlug}`;

    const pendingItems = await this.dataSource.query(
      `SELECT
        csi.stock_item_id,
        csi.install_latitude,
        csi.install_longitude,
        si.serial_number,
        si.tombamento_code,
        sp.name AS product_name,
        sp.category,
        sp.manufacturer,
        sp.model
       FROM \`${schema}\`.\`contract_stock_items\` csi
       INNER JOIN \`${schema}\`.\`stock_items\` si ON si.id = csi.stock_item_id
       INNER JOIN \`${schema}\`.\`stock_products\` sp ON sp.id = si.product_id
       WHERE csi.contract_id = ? AND csi.removed_at IS NULL`,
      [contractId],
    );

    if (!pendingItems.length) return;

    const [existingOs] = await this.dataSource.query(
      `SELECT id, number FROM \`${schema}\`.\`occurrence_service_orders\`
       WHERE contract_id = ? AND reason = 'Recolhimento' AND status != 'closed'
       LIMIT 1`,
      [contractId],
    );

    if (existingOs) {
      console.error(
        `OS de recolhimento ja aberta (contrato ${contractId}, OS #${existingOs.number}) — criacao ignorada`,
      );
      return;
    }

    const [client] = await this.dataSource.query(
      `SELECT address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_zip, address_ibge_code, address_zone, address_lat, address_lng
       FROM \`${schema}\`.\`clients\` WHERE id = ?`,
      [contract.client_id],
    );

    const mappedItems = pendingItems.map((row: any) => ({
      stock_item_id: Number(row.stock_item_id),
      product_name: String(row.product_name || ''),
      tombamento_code: String(row.tombamento_code || ''),
      serial_number: row.serial_number?.trim() ? row.serial_number.trim() : null,
      install_latitude:
        row.install_latitude != null ? String(row.install_latitude) : null,
      install_longitude:
        row.install_longitude != null ? String(row.install_longitude) : null,
    }));

    const clientAddress = this.buildClientAddressLine(client || {});
    const resolvedInstall = resolveContractInstallationAddress(contract, client || {});
    const description = this.buildCollectionDescription(
      mappedItems,
      clientAddress,
      formatResolvedAddress(resolvedInstall) || null,
    );
    const complaint = this.buildCollectionComplaint(mappedItems);
    const equipment = mappedItems.map((item) => ({
      product_name: item.product_name,
      tombamento_code: item.tombamento_code,
      serial_number: item.serial_number,
      stock_item_id: item.stock_item_id,
    }));

    const clientName = contract.client_name || 'Cliente';
    const occurrence = await this.occurrencesService.create(
      providerSlug,
      contractId,
      {
        type: 'presential',
        title: `Recolhimento de equipamento — ${clientName}`,
        description,
      },
      logContext?.userId,
      logContext?.ipAddress,
    );

    await this.occurrenceServiceOrdersService.create(
      providerSlug,
      occurrence.id,
      {
        contractId,
        reason: 'Recolhimento',
        complaint,
        equipment,
      },
      logContext?.userId,
      logContext?.ipAddress,
    );
  }

  async updateStatus(providerSlug: string, id: number, status: string, logContext?: LogContext) {
    const contract = await this.findOne(providerSlug, id);

    if (status === 'suspended' && contract.status === 'active') {
      return this.suspendContract(providerSlug, id, logContext);
    }
    if (status === 'active' && contract.status === 'suspended') {
      return this.reactivateContract(providerSlug, id, logContext);
    }
    if (status === 'active' && contract.status === 'inactive') {
      const { mikrotikWarning } = await this.activateFromInactive(providerSlug, id, contract, logContext);
      const updated = await this.findOne(providerSlug, id);
      return {
        message: mikrotikWarning
          ? 'Contrato ativado no sistema, mas houve problema no Mikrotik'
          : 'Contrato ativado com sucesso',
        status: 'active',
        mikrotikWarning,
        ...updated,
      };
    }

    const allowedStatuses: ContractStatus[] = ['inactive', 'active', 'suspended', 'cancelled'];
    if (!allowedStatuses.includes(status as ContractStatus)) {
      throw new BadRequestException(
        `Status inválido: "${status}". Valores permitidos: inactive, active, suspended, cancelled.`,
      );
    }
    if (status !== 'cancelled' && status !== contract.status) {
      throw new BadRequestException(
        `Transição de status inválida: de "${contract.status}" para "${status}" não é permitida. Use as ações específicas (suspender, reativar, cancelar) quando aplicável.`,
      );
    }

    const schema = `provix_isp_${providerSlug}`;

    if (status !== contract.status) {
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`contracts\` SET status = ?, updated_at = NOW(), status_changed_at = NOW() WHERE id = ?`,
        [status, id],
      );
    } else {
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`contracts\` SET status = ?, updated_at = NOW() WHERE id = ?`,
        [status, id],
      );
    }

    if (status === 'cancelled') {
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`contracts\` SET ip_address = NULL, updated_at = NOW() WHERE id = ?`,
        [id],
      );

      let mikrotikWarning: string | undefined;
      // Idempotente: sempre tenta remover secret/credencial ao cancelar
      // (cobre contratos cancelados antes desta correcao).
      if (contract.pppoe_username?.trim()) {
        try {
          const nas = await this.getNasForContract(providerSlug, contract);

          if (nas?.type === 'radius_nas') {
            const result = await this.applyRadius(providerSlug, contract, async (radiusNas, radiusSecret) => {
              await this.radiusService.removeRadiusCredential(
                providerSlug,
                contract.pppoe_username,
              );
              const activeSession = await this.radiusService.getActiveSessionForDisconnect(
                providerSlug,
                contract.pppoe_username,
                radiusNas.host,
              );
              const coaHost = String(radiusNas.radius_incoming_host || radiusNas.host || '').trim();
              await this.radiusService.sendDisconnectRequest(
                coaHost,
                radiusSecret,
                contract.pppoe_username,
                providerSlug,
                {
                  acctSessionId: activeSession?.acctsessionid,
                  nasIpAddress: activeSession?.nasipaddress || radiusNas.host,
                },
                await this.getProviderCoaPort(providerSlug),
              );
            });
            if (!result.applied) {
              mikrotikWarning = result.warning;
              await this.dataSource.query(
                `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 0, mikrotik_sync_error = ? WHERE id = ?`,
                [result.warning, id],
              );
            } else {
              await this.dataSource.query(
                `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 0, mikrotik_sync_error = NULL WHERE id = ?`,
                [id],
              );
            }
          } else {
            const result = await this.applyMikrotik(providerSlug, contract, async (mkNas, password) => {
              const vpnOpts = mikrotikVpnOptionsFromNas(mkNas);
              await this.mikrotikService.removePppoeSecret(
                mkNas.host,
                mkNas.port,
                mkNas.username,
                password,
                contract.pppoe_username,
                vpnOpts,
              );
            });
            if (!result.applied) {
              mikrotikWarning = result.warning;
              await this.dataSource.query(
                `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 0, mikrotik_sync_error = ? WHERE id = ?`,
                [result.warning, id],
              );
            } else {
              await this.dataSource.query(
                `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 0, mikrotik_sync_error = NULL WHERE id = ?`,
                [id],
              );
            }
          }
        } catch (e: any) {
          mikrotikWarning = e.message;
          await this.dataSource.query(
            `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 0, mikrotik_sync_error = ? WHERE id = ?`,
            [e.message, id],
          );
        }

        try {
          await this.pppoeService.closeOpenSessionsOnCancel(providerSlug, id);
        } catch (sessErr: any) {
          console.error(`[Cancelamento] Erro ao fechar sessoes PPPoE: ${sessErr.message}`);
        }
      }

      try {
        const onu = await this.onuService.findByContract(providerSlug, id);
        if (onu && onu.status === 'provisioned') {
          await this.onuService.remove(providerSlug, id, logContext?.userId, logContext?.ipAddress);
        }
      } catch (e: any) {
        console.error(`Erro ao remover ONU contrato ${id}: ${e.message}`);
      }

      if (contract.status !== 'cancelled') {
        try {
          await this.createCollectionOccurrenceOnCancel(providerSlug, id, contract, logContext);
        } catch (e: any) {
          console.error(`Erro ao gerar ocorrencia/OS de recolhimento contrato ${id}: ${e.message}`);
        }

        try {
          await this.activityLogsService.log(providerSlug, {
            clientId: contract.client_id,
            contractId: id,
            application: 'provix',
            userId: logContext?.userId,
            userName: logContext?.userName,
            relatedObject: `Contrato #${String(id).slice(0, 8)}`,
            action: mikrotikWarning
              ? `Contrato cancelado — aviso Mikrotik: ${mikrotikWarning}`
              : 'Contrato cancelado — secret PPPoE removido e sessao derrubada no Mikrotik',
            ipAddress: logContext?.ipAddress,
          });
        } catch (logError: any) {
          console.error('[ActivityLog] Falha ao registrar log de cancelamento:', logError?.message);
        }
      }

      const updated = await this.findOne(providerSlug, id);
      return {
        ...updated,
        ...(mikrotikWarning
          ? {
              message: 'Contrato cancelado no sistema, mas houve problema no Mikrotik',
              mikrotikWarning,
            }
          : { message: 'Contrato cancelado com sucesso' }),
      };
    }

    return this.findOne(providerSlug, id);
  }

  async listOpenInvoices(providerSlug: string, id: number) {
    await this.findOne(providerSlug, id);
    const schema = `provix_isp_${providerSlug}`;
    const rows = await this.dataSource.query(
      `SELECT id, reference_month, due_date, total, status
       FROM \`${schema}\`.\`invoices\`
       WHERE contract_id = ? AND status IN ('pending', 'overdue', 'open')
       ORDER BY due_date ASC, id ASC`,
      [id],
    );
    return rows.map((row: any) => ({
      id: row.id,
      reference_month: row.reference_month,
      due_date: row.due_date,
      total: Number(row.total),
      status: row.status,
    }));
  }

  async remove(providerSlug: string, id: number, reason: string, logContext?: LogContext) {
    const motive = String(reason || '').trim();
    if (!motive) {
      throw new BadRequestException('Informe o motivo da exclusao');
    }
    const contract = await this.findOne(providerSlug, id);
    if (contract.status === 'active' || contract.status === 'suspended') {
      throw new BadRequestException('Cancele o contrato antes de excluir.');
    }
    const openInvoices = await this.listOpenInvoices(providerSlug, id);
    if (openInvoices.length) {
      throw new BadRequestException('Este contrato tem fatura em aberto');
    }

    const schema = `provix_isp_${providerSlug}`;
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      await qr.query(
        `UPDATE \`${schema}\`.\`contracts\`
         SET unified_billing_parent_id = NULL, updated_at = NOW()
         WHERE id = ? OR unified_billing_parent_id = ?`,
        [id, id],
      );
      await qr.query(
        `DELETE FROM \`${schema}\`.\`contract_stock_items\` WHERE contract_id = ?`,
        [id],
      );
      const removed = await qr.query(
        `DELETE FROM \`${schema}\`.\`contracts\` WHERE id = ?`,
        [id],
      );
      const affected = Number(removed?.affectedRows ?? removed?.[0]?.affectedRows ?? 0);
      if (!affected) {
        throw new NotFoundException('Contrato nao encontrado');
      }
      await qr.commitTransaction();
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }

    try {
      await this.activityLogsService.log(providerSlug, {
        clientId: contract.client_id,
        contractId: id,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: `Contrato #${id}`,
        action: `Contrato excluido. Motivo: ${motive}`,
        ipAddress: logContext?.ipAddress,
      });
    } catch (logError: any) {
      console.error('[ActivityLog] Falha ao registrar exclusao de contrato:', logError?.message);
    }

    return { message: 'Contrato excluido com sucesso' };
  }

  async getChangePlanPreview(providerSlug: string, contractId: number, newPlanId: number) {
    const schema = `provix_isp_${providerSlug}`;

    const [contract] = await this.dataSource.query(
      `
      SELECT ct.*, sp.name AS current_plan_name, sp.price AS current_price
      FROM \`${schema}\`.contracts ct
      JOIN \`${schema}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    if (!contract) throw new NotFoundException('Contrato nao encontrado');
    if (!this.allowsPlanChange(contract.status)) {
      throw new BadRequestException(
        'Somente contratos ativos, inativos ou suspensos podem ter o plano alterado',
      );
    }

    const [newPlan] = await this.dataSource.query(
      `
      SELECT id, name, price, mikrotik_profile, download_mbps, upload_mbps
      FROM \`${schema}\`.service_plans
      WHERE id = ? AND is_active = 1
    `,
      [newPlanId],
    );

    if (!newPlan) throw new NotFoundException('Plano nao encontrado');
    if (Number(newPlan.id) === Number(contract.service_plan_id)) {
      throw new BadRequestException('O cliente ja esta neste plano');
    }

    const pendingInvoices = await this.dataSource.query(
      `
      SELECT id, amount, total, due_date
      FROM \`${schema}\`.invoices
      WHERE contract_id = ? AND status IN ('pending', 'overdue')
      ORDER BY due_date ASC
    `,
      [contractId],
    );

    const totalPending = pendingInvoices.reduce(
      (sum: number, inv: any) => sum + parseFloat(inv.total ?? inv.amount ?? 0),
      0,
    );

    const today = new Date();
    const dueDay = contract.due_day || 10;
    const monthlyAmount = parseFloat(newPlan.price);

    const { firstDueDate, firstAmount, isProportional } = this.carneService.calculateProportional(
      today,
      dueDay,
      monthlyAmount,
    );

    const newInvoicesPreview = pendingInvoices.map((_: any, i: number) => {
      const dueDate = this.carneService.addDueMonths(firstDueDate, i, dueDay);
      return {
        numero: i + 1,
        due_date: this.formatDateISO(dueDate),
        amount: i === 0 ? firstAmount : monthlyAmount,
        is_proportional: i === 0 && isProportional,
      };
    });

    const { profile } = await this.getPlanMikrotikInfo(providerSlug, newPlanId);

    return {
      current_plan: contract.current_plan_name,
      current_price: contract.current_price,
      new_plan: newPlan.name,
      new_price: newPlan.price,
      new_mikrotik_profile: profile,
      pending_invoices: pendingInvoices.map((inv: any) => ({
        id: inv.id,
        amount: parseFloat(inv.total ?? inv.amount ?? 0),
        due_date: inv.due_date,
      })),
      pending_total: Math.round(totalPending * 100) / 100,
      new_invoices_preview: newInvoicesPreview,
      new_total: Math.round(newInvoicesPreview.reduce((s: number, i: any) => s + i.amount, 0) * 100) / 100,
    };
  }

  async changePlan(
    providerSlug: string,
    contractId: number,
    newPlanId: number,
    cancelPendingInvoices: boolean,
    logContext?: LogContext,
  ) {
    const schema = `provix_isp_${providerSlug}`;

    const contract = await this.findOne(providerSlug, contractId);
    if (!this.allowsPlanChange(contract.status)) {
      throw new BadRequestException(
        'Somente contratos ativos, inativos ou suspensos podem ter o plano alterado',
      );
    }

    const currentPlanName = contract.plan_name;

    const [newPlan] = await this.dataSource.query(
      `
      SELECT id, name, price, mikrotik_profile, download_mbps, upload_mbps
      FROM \`${schema}\`.service_plans
      WHERE id = ? AND is_active = 1
    `,
      [newPlanId],
    );

    if (!newPlan) throw new NotFoundException('Plano nao encontrado');
    if (Number(newPlan.id) === Number(contract.service_plan_id)) {
      throw new BadRequestException('O cliente ja esta neste plano');
    }

    const pendingInvoices = await this.dataSource.query(
      `
      SELECT id, amount, total, due_date
      FROM \`${schema}\`.invoices
      WHERE contract_id = ? AND status IN ('pending', 'overdue')
      ORDER BY due_date ASC
    `,
      [contractId],
    );

    const [lastInvoice] = await this.dataSource.query(
      `
      SELECT gateway, payment_method
      FROM \`${schema}\`.invoices
      WHERE contract_id = ? AND gateway IS NOT NULL
      ORDER BY id DESC
      LIMIT 1
    `,
      [contractId],
    );

    const gateway = contract.gateway || lastInvoice?.gateway || 'internal';
    const paymentMethod =
      contract.payment_type || contract.payment_method || lastInvoice?.payment_method || 'pix';

    const newInvoiceIds: number[] = [];

    if (cancelPendingInvoices && pendingInvoices.length > 0) {
      for (const inv of pendingInvoices) {
        await this.nfcomService.cancelarNotasAutorizadasDaFatura(
          providerSlug,
          Number(inv.id),
          'Cancelamento do boleto na troca de plano',
        );
      }
      await this.dataSource.query(
        `
        UPDATE \`${schema}\`.invoices SET
          status = 'cancelled', updated_at = NOW()
        WHERE contract_id = ? AND status IN ('pending', 'overdue')
      `,
        [contractId],
      );
      for (const inv of pendingInvoices) {
        await this.nfcomService.excluirNotasNaoAutorizadasDaFatura(providerSlug, Number(inv.id));
      }

      const today = new Date();
      const dueDay = contract.due_day || 10;
      const monthlyAmount = parseFloat(newPlan.price);

      const { firstDueDate, firstAmount } = this.carneService.calculateProportional(
        today,
        dueDay,
        monthlyAmount,
      );

      const months = pendingInvoices.length;

      for (let i = 0; i < months; i++) {
        const dueDate = this.carneService.addDueMonths(firstDueDate, i, dueDay);
        const amount = i === 0 ? firstAmount : monthlyAmount;
        const dueDateStr = this.formatDateISO(dueDate);
        const refMonth = this.referenceMonth(dueDate);

        const result = await this.dataSource.query(
          `
          INSERT INTO \`${schema}\`.invoices
            (contract_id, client_id, reference_month, amount, discount, fine, interest,
             total, status, due_date, gateway, payment_method)
          VALUES (?, ?, ?, ?, 0, 0, 0, ?, 'pending', ?, ?, ?)
        `,
          [
            contractId,
            contract.client_id,
            refMonth,
            amount,
            amount,
            dueDateStr,
            gateway,
            paymentMethod,
          ],
        );

        const invoiceId = result.insertId;
        newInvoiceIds.push(invoiceId);

        if (gateway === 'internal') {
          try {
            await this.internalBillingService.generatePix(providerSlug, String(invoiceId), amount);
          } catch (err: any) {
            console.error(`Erro ao gerar PIX na troca de plano fatura ${invoiceId}: ${err.message}`);
          }
        }
      }
    }

    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.contracts SET
        service_plan_id = ?,
        price = ?,
        updated_at = NOW()
      WHERE id = ?
    `,
      [newPlanId, newPlan.price, contractId],
    );

    let mikrotikUpdated = false;
    let radiusUpdated = false;
    let mikrotikWarning: string | undefined;

    if (contract.pppoe_username?.trim()) {
      const nas = await this.getNasForContract(providerSlug, contract);

      if (nas?.type === 'radius_nas') {
        try {
          const { downloadMbps, uploadMbps } = await this.getPlanBandwidth(
            providerSlug,
            newPlan.id,
          );
          const result = await this.applyRadius(
            providerSlug,
            contract,
            async (radiusNas, radiusSecret) => {
              if (contract.status === 'suspended') {
                await this.radiusService.setRadiusSuspendedState(
                  providerSlug,
                  contract.pppoe_username,
                  true,
                  undefined,
                  undefined,
                  this.resolveRadiusBloqueioCidr(radiusNas),
                  String(radiusNas.host || ''),
                );
              } else {
                await this.radiusService.updateRadiusBandwidth(
                  providerSlug,
                  contract.pppoe_username,
                  downloadMbps,
                  uploadMbps,
                );
              }
              const activeSession = await this.radiusService.getActiveSessionForDisconnect(
                providerSlug,
                contract.pppoe_username,
                radiusNas.host,
              );
              const coaHost = String(radiusNas.radius_incoming_host || radiusNas.host || '').trim();
              await this.radiusService.sendDisconnectRequest(
                coaHost,
                radiusSecret,
                contract.pppoe_username,
                providerSlug,
                {
                  acctSessionId: activeSession?.acctsessionid,
                  nasIpAddress: activeSession?.nasipaddress || radiusNas.host,
                },
                await this.getProviderCoaPort(providerSlug),
              );
            },
          );

          if (result.applied) {
            radiusUpdated = true;
            await this.dataSource.query(
              `UPDATE \`${schema}\`.contracts SET mikrotik_sync_error = NULL WHERE id = ?`,
              [contractId],
            );
          } else {
            mikrotikWarning = result.warning;
            await this.dataSource.query(
              `UPDATE \`${schema}\`.contracts SET mikrotik_sync_error = ? WHERE id = ?`,
              [result.warning, contractId],
            );
          }
        } catch (err: any) {
          mikrotikWarning = err?.message || 'Erro ao sincronizar RADIUS na troca de plano';
          console.error(`[changePlan] Erro ao sincronizar RADIUS: ${mikrotikWarning}`);
          await this.dataSource.query(
            `UPDATE \`${schema}\`.contracts SET mikrotik_sync_error = ? WHERE id = ?`,
            [mikrotikWarning, contractId],
          );
        }
      } else {
        try {
          const { profile, rateLimit } = await this.getPlanMikrotikInfo(providerSlug, newPlanId);
          const targetProfile =
            contract.status === 'suspended' ? MIKROTIK_SUSPENDED_PROFILE : profile;
          const result = await this.applyMikrotik(providerSlug, contract, async (mkNas, password) => {
            const vpnOpts = mikrotikVpnOptionsFromNas(mkNas);
            await this.mikrotikService.changePppoeProfile(
              mkNas.host,
              mkNas.port,
              mkNas.username,
              password,
              contract.pppoe_username,
              targetProfile,
              rateLimit,
              vpnOpts,
            );
            await this.mikrotikService.terminateSession(
              mkNas.host,
              mkNas.port,
              mkNas.username,
              password,
              contract.pppoe_username,
              vpnOpts,
            );
          });

          if (result.applied) {
            mikrotikUpdated = true;
            await this.dataSource.query(
              `UPDATE \`${schema}\`.contracts SET mikrotik_sync_error = NULL WHERE id = ?`,
              [contractId],
            );
          } else {
            mikrotikWarning = result.warning;
            await this.dataSource.query(
              `UPDATE \`${schema}\`.contracts SET mikrotik_sync_error = ? WHERE id = ?`,
              [result.warning, contractId],
            );
          }
        } catch (err: any) {
          mikrotikWarning = err.message;
          await this.dataSource.query(
            `UPDATE \`${schema}\`.contracts SET mikrotik_sync_error = ? WHERE id = ?`,
            [err.message, contractId],
          );
        }
      }
    }

    const { profile: newProfile } = await this.getPlanMikrotikInfo(providerSlug, newPlanId);
    const { downloadMbps: newDown, uploadMbps: newUp } = await this.getPlanBandwidth(
      providerSlug,
      newPlanId,
    );

    const actionParts = [
      `Plano alterado de "${currentPlanName}" para "${newPlan.name}"`,
      cancelPendingInvoices && pendingInvoices.length > 0
        ? `${pendingInvoices.length} fatura(s) cancelada(s) e ${newInvoiceIds.length} nova(s) gerada(s)`
        : pendingInvoices.length > 0
          ? 'Faturas existentes mantidas'
          : null,
      radiusUpdated
        ? `Banda RADIUS atualizada para ${newDown}/${newUp} Mbps (Disconnect enviado)`
        : mikrotikUpdated
          ? `Profile PPPoE atualizado para "${newProfile}" no Mikrotik`
          : mikrotikWarning || 'Mikrotik/RADIUS nao atualizado (offline ou sem NAS)',
    ].filter(Boolean);

    await this.activityLogsService.log(providerSlug, {
      clientId: contract.client_id,
      contractId,
      application: 'provix',
      userId: logContext?.userId,
      userName: logContext?.userName,
      relatedObject: `Contrato #${contractId}`,
      action: actionParts.join(' — '),
      ipAddress: logContext?.ipAddress,
    });

    return {
      message: mikrotikWarning
        ? 'Plano alterado no sistema, mas houve problema no Mikrotik/RADIUS'
        : 'Plano alterado com sucesso',
      new_plan: newPlan.name,
      previous_plan: currentPlanName,
      invoices_cancelled: cancelPendingInvoices ? pendingInvoices.length : 0,
      invoices_generated: newInvoiceIds.length,
      mikrotik_updated: mikrotikUpdated,
      radius_updated: radiusUpdated,
      mikrotik_warning: mikrotikWarning,
    };
  }
}
