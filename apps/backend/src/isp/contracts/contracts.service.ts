import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';
import { CreateContractDto } from './dto/create-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { contractNasNameExpr } from '../common/contract-nas-name.sql';
import { ServiceOrdersService } from '../service-orders/service-orders.service';
import { MikrotikService, MIKROTIK_SUSPENDED_PROFILE, mikrotikVpnOptionsFromNas } from '../nas/mikrotik.service';
import { PppoeService } from '../pppoe/pppoe.service';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { EfiService } from '../gateways/efi/efi.service';
import { AsaasService } from '../gateways/asaas/asaas.service';
import { GatewaysService } from '../gateways/gateways.service';
import { OnuService } from '../olt/onu.service';
import { OccurrencesService } from '../occurrences/occurrences.service';
import { CarneService } from '../financial/carne.service';
import { InternalBillingService } from '../gateways/internal/internal-billing.service';
import {
  isTechnologyAllowedForMedium,
  isValidAnatelDiciAccessMedium,
  isValidAnatelDiciAccessTechnology,
} from '../anatel/anatel-dici-access.constants';

interface LogContext {
  userId?: string;
  userName?: string;
  ipAddress?: string;
}

@Injectable()
export class ContractsService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private serviceOrdersService: ServiceOrdersService,
    private mikrotikService: MikrotikService,
    private pppoeService: PppoeService,
    private activityLogsService: ActivityLogsService,
    private efiService: EfiService,
    private asaasService: AsaasService,
    private gatewaysService: GatewaysService,
    private onuService: OnuService,
    private occurrencesService: OccurrencesService,
    private carneService: CarneService,
    private internalBillingService: InternalBillingService,
  ) {}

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
    const rateLimit = `${plan?.download_mbps || 0}M/${plan?.upload_mbps || 0}M`;
    return { profile, rateLimit };
  }

  private async getPlanProfile(providerSlug: string, planId: number | string): Promise<string> {
    const info = await this.getPlanMikrotikInfo(providerSlug, planId);
    return info.profile;
  }

  private async getNasForContract(providerSlug: string, contract: { nas_id?: number | string; pop_id?: number | string }) {
    const schema = `provix_isp_${providerSlug}`;

    if (contract.nas_id) {
      const [nas] = await this.dataSource.query(
        `SELECT * FROM \`${schema}\`.\`nas\` WHERE id = ? AND is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
        [contract.nas_id],
      );
      if (nas) return nas;
    }

    if (contract.pop_id) {
      const [nas] = await this.dataSource.query(
        `SELECT * FROM \`${schema}\`.\`nas\` WHERE pop_id = ? AND is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
        [contract.pop_id],
      );
      if (nas) return nas;
    }

    const [fallback] = await this.dataSource.query(
      `SELECT * FROM \`${schema}\`.\`nas\` WHERE is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
    );
    return fallback || null;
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
    if (!nas.password_encrypted) {
      return { applied: false, warning: 'NAS sem senha API configurada' };
    }

    if (contract.id) {
      await this.persistResolvedNas(providerSlug, contract.id, nas);
    }

    const password = this.decryptPassword(nas.password_encrypted);
    await action(nas, password);
    return { applied: true };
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
      const configured = await this.gatewaysService.getConfigured(providerSlug);
      if (configured.length === 1) {
        resolved = configured[0].value;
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

  async findAll(providerSlug: string, filters?: { clientId?: string; status?: string; page?: number; limit?: number }) {
    const schema = `provix_isp_${providerSlug}`;
    const page = filters?.page || 1;
    const limit = filters?.limit || 15;
    const offset = (page - 1) * limit;
    let where = 'WHERE 1=1';
    const params: any[] = [];
    if (filters?.clientId) { where += ' AND co.client_id = ?'; params.push(filters.clientId); }
    if (filters?.status) { where += ' AND co.status = ?'; params.push(filters.status); }

    const [cnt] = await this.dataSource.query(`SELECT COUNT(*) as total FROM \`${schema}\`.\`contracts\` co ${where}`, params);
    const extras = this.contractSelectExtras(schema);
    const data = await this.dataSource.query(
      `SELECT co.*, ${extras} FROM \`${schema}\`.\`contracts\` co LEFT JOIN \`${schema}\`.\`clients\` cl ON co.client_id = cl.id LEFT JOIN \`${schema}\`.\`service_plans\` sp ON co.service_plan_id = sp.id LEFT JOIN \`${schema}\`.\`pops\` p ON co.pop_id = p.id LEFT JOIN \`${schema}\`.\`nas\` n ON co.nas_id = n.id ${where} ORDER BY co.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    return { data, total: +cnt.total, page, limit, totalPages: Math.ceil(+cnt.total / limit) };
  }

  async findOne(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const extras = this.contractSelectExtras(schema);
    const [contract] = await this.dataSource.query(
      `SELECT co.*, ${extras} FROM \`${schema}\`.\`contracts\` co LEFT JOIN \`${schema}\`.\`clients\` cl ON co.client_id = cl.id LEFT JOIN \`${schema}\`.\`service_plans\` sp ON co.service_plan_id = sp.id LEFT JOIN \`${schema}\`.\`pops\` p ON co.pop_id = p.id LEFT JOIN \`${schema}\`.\`nas\` n ON co.nas_id = n.id WHERE co.id = ?`, [id]
    );
    if (!contract) throw new NotFoundException('Contrato não encontrado');
    const enriched = await this.enrichGateway(providerSlug, contract);
    enriched.dici_fiber_link = await this.hasDiciFiberLink(schema, id);
    return enriched;
  }

  async findByClient(providerSlug: string, clientId: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const nasName = contractNasNameExpr(schema, 'co');
    return this.dataSource.query(
      `SELECT co.*, sp.name as plan_name, p.name as pop_name, ${nasName} AS nas_name FROM \`${schema}\`.\`contracts\` co LEFT JOIN \`${schema}\`.\`service_plans\` sp ON co.service_plan_id = sp.id LEFT JOIN \`${schema}\`.\`pops\` p ON co.pop_id = p.id LEFT JOIN \`${schema}\`.\`nas\` n ON co.nas_id = n.id WHERE co.client_id = ? ORDER BY co.created_at DESC`, [clientId]
    );
  }

  async create(providerSlug: string, dto: CreateContractDto, userId?: string) {
    const schema = `provix_isp_${providerSlug}`;
    let id: number;

    this.validateDiciAccessFields(dto.accessMedium, dto.accessTechnology);

    let gateway = dto.gateway || null;
    if (!gateway) {
      const configured = await this.gatewaysService.getConfigured(providerSlug);
      if (configured.length === 1) {
        gateway = configured[0].value;
      }
    }

    try {
      const result = await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`contracts\` (type, client_id, service_plan_id, pop_id, nas_id, pppoe_username, pppoe_password, mac_address, price, portador, gateway, payment_method, payment_type, due_day, start_date, end_date, installation_address, billing_address, notes, access_medium, access_technology, status, status_changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'inactive', NOW())`,
        [
          dto.type,
          dto.clientId,
          dto.servicePlanId,
          dto.popId || null,
          dto.nasId || null,
          dto.pppoeUsername || null,
          dto.pppoePassword || null,
          dto.macAddress || null,
          dto.price,
          dto.portador || null,
          gateway,
          dto.paymentMethod,
          dto.paymentType || dto.paymentMethod,
          dto.dueDay,
          dto.startDate,
          dto.endDate || null,
          dto.installationAddress || null,
          dto.billingAddress || null,
          dto.notes || null,
          dto.accessMedium || null,
          dto.accessTechnology || null,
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

    // Mikrotik integration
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
          );
          await this.dataSource.query(
            `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 1, mikrotik_sync_error = NULL WHERE id = ?`,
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

    const fields: string[] = [];
    const values: any[] = [];
    if (dto.price !== undefined) { fields.push('price = ?'); values.push(dto.price); }
    if (dto.dueDay !== undefined) { fields.push('due_day = ?'); values.push(dto.dueDay); }
    if (dto.pppoeUsername !== undefined) { fields.push('pppoe_username = ?'); values.push(dto.pppoeUsername); }
    if (dto.pppoePassword !== undefined) { fields.push('pppoe_password = ?'); values.push(dto.pppoePassword); }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }
    if (dto.deviceType !== undefined) { fields.push('device_type = ?'); values.push(dto.deviceType || null); }
    if (dto.deviceAccessPort !== undefined) { fields.push('device_access_port = ?'); values.push(dto.deviceAccessPort); }
    if (dto.popId !== undefined) { fields.push('pop_id = ?'); values.push(dto.popId || null); }
    if (dto.nasId !== undefined) { fields.push('nas_id = ?'); values.push(dto.nasId || null); }
    if (dto.gateway !== undefined) { fields.push('gateway = ?'); values.push(dto.gateway || null); }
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

  async suspendContract(providerSlug: string, contractId: number | string, logContext?: LogContext) {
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
      const result = await this.applyMikrotik(providerSlug, contract, async (nas, password) => {
        const vpnOpts = mikrotikVpnOptionsFromNas(nas);
        await this.mikrotikService.ensureSuspensionSetup(nas.host, nas.port, nas.username, password, vpnOpts);
        await this.mikrotikService.changePppoeProfile(
          nas.host,
          nas.port,
          nas.username,
          password,
          contract.pppoe_username,
          MIKROTIK_SUSPENDED_PROFILE,
          undefined,
          vpnOpts,
        );
        await this.mikrotikService.terminateSession(
          nas.host,
          nas.port,
          nas.username,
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
          const nas = await this.getNasForContract(providerSlug, contract);
          if (nas?.password_encrypted) {
            const password = this.decryptPassword(nas.password_encrypted);
            await this.pppoeService.recordSuspensionSession(
              providerSlug,
              contractId,
              contract.pppoe_username,
              { id: nas.id, host: nas.host, port: nas.port, username: nas.username, connection_type: nas.connection_type, vpn_tunnel_ip: nas.vpn_tunnel_ip },
              password,
            );
          }
        } catch (logErr: any) {
          console.error('[Suspensão] Erro ao registrar log PPPoE:', logErr.message);
        }
      }
    } catch (e: any) {
      mikrotikWarning = e.message;
      await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [e.message, contractId]);
    }

    await this.activityLogsService.log(providerSlug, {
      clientId: contract.client_id,
      contractId,
      application: 'provix',
      userId: logContext?.userId,
      userName: logContext?.userName,
      relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
      action: 'Contrato suspenso — profile PPPoE alterado para suspenso no Mikrotik',
      ipAddress: logContext?.ipAddress,
    });

    const updated = await this.findOne(providerSlug, contractId);
    return {
      message: mikrotikWarning
        ? 'Contrato suspenso no sistema, mas houve problema no Mikrotik'
        : 'Contrato suspenso com sucesso',
      status: 'suspended',
      mikrotikWarning,
      ...updated,
    };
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
      const { profile, rateLimit } = await this.getPlanMikrotikInfo(providerSlug, contract.service_plan_id);
      const result = await this.applyMikrotik(providerSlug, contract, async (nas, password) => {
        await this.mikrotikService.reactivatePppoeSecret(
          nas.host,
          nas.port,
          nas.username,
          password,
          contract.pppoe_username,
          profile,
          rateLimit,
          mikrotikVpnOptionsFromNas(nas),
        );
      });
      if (!result.applied) {
        mikrotikWarning = result.warning;
        await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [result.warning, contractId]);
      } else {
        await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = NULL WHERE id = ?`, [contractId]);
        try {
          await this.pppoeService.recordReactivationSession(providerSlug, contractId);
        } catch (logErr: any) {
          console.error('[Reativação] Erro ao registrar log PPPoE:', logErr.message);
        }
      }
    } catch (e: any) {
      mikrotikWarning = e.message;
      await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [e.message, contractId]);
    }

    await this.activityLogsService.log(providerSlug, {
      clientId: contract.client_id,
      contractId,
      application: 'provix',
      userId: logContext?.userId,
      userName: logContext?.userName,
      relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
      action: 'Contrato reativado',
      ipAddress: logContext?.ipAddress,
    });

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

    const [gatewayConfig] = await this.dataSource.query(
      `
      SELECT gateway, auto_boleto, auto_boleto_months
      FROM \`${schema}\`.gateway_configs
      WHERE active = 1 AND auto_boleto = 1
      LIMIT 1
    `,
    );

    if (!gatewayConfig) return;

    if (userId) {
      const [user] = await this.dataSource.query(
        `SELECT role FROM \`${schema}\`.isp_users WHERE id = ? AND is_active = 1`,
        [userId],
      );
      if (!user || !['admin', 'financial'].includes(user.role)) return;
    }

    const [contract] = await this.dataSource.query(
      `
      SELECT ct.*, sp.price AS amount, sp.name AS plan_name
      FROM \`${schema}\`.contracts ct
      JOIN \`${schema}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    if (!contract) return;

    const months = gatewayConfig.auto_boleto_months === 12 ? 12 : 6;
    const amount = parseFloat(contract.amount || contract.price || 0);

    for (let i = 0; i < months; i++) {
      const dueDate = new Date();
      dueDate.setMonth(dueDate.getMonth() + i);
      if (contract.due_day) {
        const lastDay = new Date(dueDate.getFullYear(), dueDate.getMonth() + 1, 0).getDate();
        dueDate.setDate(Math.min(contract.due_day, lastDay));
      }
      const dueDateStr = dueDate.toISOString().split('T')[0];
      const refMonth = `${dueDate.getFullYear()}-${String(dueDate.getMonth() + 1).padStart(2, '0')}`;

      try {
        const result = await this.dataSource.query(
          `
          INSERT INTO \`${schema}\`.invoices
            (contract_id, client_id, reference_month, amount, discount, fine, interest,
             total, status, due_date)
          VALUES (?, ?, ?, ?, 0, 0, 0, ?, 'pending', ?)
        `,
          [contractId, contract.client_id, refMonth, amount, amount, dueDateStr],
        );
        const invoiceId = result.insertId;

        if (gatewayConfig.gateway === 'asaas') {
          await this.asaasService.generateBoleto(providerSlug, invoiceId);
        } else if (gatewayConfig.gateway === 'efi') {
          await this.efiService.generateBoleto(providerSlug, invoiceId);
        }
      } catch (err: any) {
        console.error(`Erro ao gerar boleto automatico fatura: ${err.message}`);
      }
    }
  }

  async syncMikrotik(providerSlug: string, id: number) {
    const contract = await this.findOne(providerSlug, id);
    const schema = `provix_isp_${providerSlug}`;

    if (!contract.pppoe_username?.trim() || !contract.pppoe_password) {
      throw new BadRequestException('Contrato sem login ou senha PPPoE configurados');
    }

    const { profile, rateLimit } = await this.getPlanMikrotikInfo(providerSlug, contract.service_plan_id);
    const enable = contract.status === 'active';

    const result = await this.applyMikrotik(providerSlug, contract, async (nas, password) => {
      await this.mikrotikService.syncPppoeSecret(
        nas.host,
        nas.port,
        nas.username,
        password,
        contract.pppoe_username,
        contract.pppoe_password,
        profile,
        rateLimit,
        enable,
        mikrotikVpnOptionsFromNas(nas),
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
    return { message: 'Mikrotik sincronizado com sucesso', synced: true };
  }

  /** inactive → active: cria/habilita secret PPPoE no Mikrotik. */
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
        const { profile, rateLimit } = await this.getPlanMikrotikInfo(providerSlug, contract.service_plan_id);
        const result = await this.applyMikrotik(providerSlug, { ...contract, id }, async (nas, password) => {
          const vpnOpts = mikrotikVpnOptionsFromNas(nas);
          await this.mikrotikService.syncPppoeSecret(
            nas.host,
            nas.port,
            nas.username,
            password,
            contract.pppoe_username,
            contract.pppoe_password,
            profile,
            rateLimit,
            true,
            vpnOpts,
          );
          await this.mikrotikService.terminateSession(
            nas.host,
            nas.port,
            nas.username,
            password,
            contract.pppoe_username,
            vpnOpts,
          );
        });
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
      } catch (e: any) {
        mikrotikWarning = e.message;
        await this.dataSource.query(
          `UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ?, mikrotik_synced = 0 WHERE id = ?`,
          [e.message, id],
        );
      }
    } else if (contract.pppoe_username?.trim()) {
      mikrotikWarning = 'Contrato sem senha PPPoE — Mikrotik nao sincronizado';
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
    const trimmedUser = newUsername?.trim();
    const trimmedPass = newPassword?.trim();
    if (!trimmedUser && !trimmedPass) {
      throw new BadRequestException('Informe login ou senha PPPoE');
    }

    const contract = await this.findOne(providerSlug, contractId);
    const oldUsername = contract.pppoe_username;
    const username = trimmedUser || oldUsername;
    const password = trimmedPass || contract.pppoe_password;

    if (!username) throw new BadRequestException('Contrato sem login PPPoE');
    if (!password) throw new BadRequestException('Informe a senha PPPoE');

    const schema = `provix_isp_${providerSlug}`;
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET pppoe_username = ?, pppoe_password = ?, updated_at = NOW() WHERE id = ?`,
      [username, password, contractId],
    );

    let mikrotikWarning: string | undefined;
    if (oldUsername) {
      const result = await this.applyMikrotik(providerSlug, { ...contract, id: contractId }, async (nas, nasPass) => {
        await this.mikrotikService.updatePppoeCredentials(
          nas.host,
          nas.port,
          nas.username,
          nasPass,
          oldUsername,
          username,
          password,
          mikrotikVpnOptionsFromNas(nas),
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
      try {
        const onu = await this.onuService.findByContract(providerSlug, id);
        if (onu && onu.status === 'provisioned') {
          await this.onuService.remove(providerSlug, id, logContext?.userId, logContext?.ipAddress);
        }
      } catch (e: any) {
        console.error(`Erro ao remover ONU contrato ${id}: ${e.message}`);
      }
    }

    return this.findOne(providerSlug, id);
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
    if (contract.status !== 'active') {
      throw new BadRequestException('Somente contratos ativos podem ter o plano alterado');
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
      const dueDate = new Date(firstDueDate);
      dueDate.setMonth(dueDate.getMonth() + i);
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
    if (contract.status !== 'active') {
      throw new BadRequestException('Somente contratos ativos podem ter o plano alterado');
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
      await this.dataSource.query(
        `
        UPDATE \`${schema}\`.invoices SET
          status = 'cancelled', updated_at = NOW()
        WHERE contract_id = ? AND status IN ('pending', 'overdue')
      `,
        [contractId],
      );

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
        const dueDate = new Date(firstDueDate);
        dueDate.setMonth(dueDate.getMonth() + i);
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
    let mikrotikWarning: string | undefined;

    if (contract.pppoe_username?.trim()) {
      try {
        const { profile, rateLimit } = await this.getPlanMikrotikInfo(providerSlug, newPlanId);
        const result = await this.applyMikrotik(providerSlug, contract, async (nas, password) => {
          const vpnOpts = mikrotikVpnOptionsFromNas(nas);
          await this.mikrotikService.changePppoeProfile(
            nas.host,
            nas.port,
            nas.username,
            password,
            contract.pppoe_username,
            profile,
            rateLimit,
            vpnOpts,
          );
          await this.mikrotikService.terminateSession(
            nas.host,
            nas.port,
            nas.username,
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

    const { profile: newProfile } = await this.getPlanMikrotikInfo(providerSlug, newPlanId);

    const actionParts = [
      `Plano alterado de "${currentPlanName}" para "${newPlan.name}"`,
      cancelPendingInvoices && pendingInvoices.length > 0
        ? `${pendingInvoices.length} fatura(s) cancelada(s) e ${newInvoiceIds.length} nova(s) gerada(s)`
        : pendingInvoices.length > 0
          ? 'Faturas existentes mantidas'
          : null,
      mikrotikUpdated
        ? `Profile PPPoE atualizado para "${newProfile}" no Mikrotik`
        : mikrotikWarning || 'Mikrotik nao atualizado (offline ou sem NAS)',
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
        ? 'Plano alterado no sistema, mas houve problema no Mikrotik'
        : 'Plano alterado com sucesso',
      new_plan: newPlan.name,
      previous_plan: currentPlanName,
      invoices_cancelled: cancelPendingInvoices ? pendingInvoices.length : 0,
      invoices_generated: newInvoiceIds.length,
      mikrotik_updated: mikrotikUpdated,
      mikrotik_warning: mikrotikWarning,
    };
  }
}
