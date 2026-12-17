import '../nas/mikrotik-routeros-patch';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';
import { RouterOSAPI } from 'node-routeros';
import {
  MikrotikService,
  MIKROTIK_SUSPENDED_PROFILE,
  buildMikrotikRateLimit,
  mikrotikVpnOptionsFromNas,
} from '../nas/mikrotik.service';
import { nasLinkedToPopSql } from '../nas/nas-pop.util';
import { RadiusService } from '../radius/radius.service';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { normalizeMacAddress } from '../../common/utils/normalize-mac.util';
import { lookupMacVendor } from '../../common/utils/lookup-mac-vendor.util';
import {
  buildRadiusUsername,
  DEFAULT_BLOCKED_CIDR,
  formatHuaweiPortId,
  RADIUS_ACTIVE_SESSION_MAX_STALE_HOURS,
  HUAWEI_INPUT_AVERAGE_RATE,
  HUAWEI_OUTPUT_AVERAGE_RATE,
  RADIUS_ACCT_NOT_STALE_SQL,
} from '../radius/huawei-vsa.util';

@Injectable()
export class PppoeService {
  private readonly logger = new Logger(PppoeService.name);
  /** Serializa rebloqueio e liberacao para os dois crons nao disputarem o mesmo secret. */
  private mikrotikSuspensionTail: Promise<void> = Promise.resolve();
  /** Uma leitura de /ppp/active por NAS. Consulta e cron esperam a mesma passagem. */
  private readonly nasReconcileInflight = new Map<
    string,
    Promise<{ opened: number; closed: number; updated: number; mikrotik_active: number }>
  >();

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private mikrotikService: MikrotikService,
    private radiusService: RadiusService,
    private activityLogsService: ActivityLogsService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  /** Anexa fabricante OUI ao payload da sessao. Somente informativo — nunca falha a consulta. */
  private async withMacVendor<T extends object>(
    payload: T,
  ): Promise<T & { mac_vendor: string | null }> {
    const row = payload as T & { caller_id?: string | null; bound_mac?: string | null };
    const mac = row?.caller_id || row?.bound_mac || null;
    let mac_vendor: string | null = null;
    if (mac) {
      try {
        const hit = await lookupMacVendor(this.dataSource, mac);
        mac_vendor = hit?.vendor ?? null;
      } catch {
        mac_vendor = null;
      }
    }
    return { ...payload, mac_vendor };
  }

  private decryptPassword(encrypted: string): string {
    const [ivHex, encryptedHex] = encrypted.split(':');
    const key = crypto.scryptSync(process.env.JWT_SECRET || 'default', 'provix-nas', 32);
    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedHex, 'hex')),
      decipher.final(),
    ]).toString();
  }

  private async getContract(slug: string, contractId: number | string) {
    const [contract] = await this.dataSource.query(
      `SELECT id, client_id, pppoe_username, pppoe_password, status, nas_id, pop_id, service_plan_id
       FROM \`${this.schema(slug)}\`.\`contracts\` WHERE id = ?`,
      [contractId],
    );
    if (!contract) throw new NotFoundException('Contrato não encontrado');
    return contract;
  }

  private async getNasForContract(slug: string, contract: { nas_id?: string; pop_id?: string }) {
    const s = this.schema(slug);

    if (contract.nas_id) {
      const [nas] = await this.dataSource.query(
        `SELECT * FROM \`${s}\`.\`nas\` WHERE id = ? AND is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
        [contract.nas_id],
      );
      if (nas) return nas;
    }

    if (contract.pop_id) {
      const [nas] = await this.dataSource.query(
        `SELECT n.* FROM \`${s}\`.\`nas\` n
         WHERE ${nasLinkedToPopSql(s, 'n')} AND n.is_active = 1 AND n.type = 'mikrotik_api'
         LIMIT 1`,
        [contract.pop_id, contract.pop_id],
      );
      if (nas) return nas;
    }

    const [fallback] = await this.dataSource.query(
      `SELECT * FROM \`${s}\`.\`nas\` WHERE is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
    );
    return fallback || null;
  }

  /**
   * Resolve NAS ativo sem filtrar por type — so para decidir branch Mikrotik vs RADIUS.
   * Nao substitui getNasForContract (que continua exclusivo mikrotik_api).
   */
  private async getNasForContractAnyType(
    slug: string,
    contract: { nas_id?: string | number; pop_id?: string | number },
  ) {
    const s = this.schema(slug);

    if (contract.nas_id) {
      const [nas] = await this.dataSource.query(
        `SELECT * FROM \`${s}\`.\`nas\` WHERE id = ? AND is_active = 1 LIMIT 1`,
        [contract.nas_id],
      );
      if (nas) return nas;
    }

    if (contract.pop_id) {
      const [nas] = await this.dataSource.query(
        `SELECT n.* FROM \`${s}\`.\`nas\` n
         WHERE ${nasLinkedToPopSql(s, 'n')} AND n.is_active = 1
         LIMIT 1`,
        [contract.pop_id, contract.pop_id],
      );
      if (nas) return nas;
    }

    const [fallback] = await this.dataSource.query(
      `SELECT * FROM \`${s}\`.\`nas\` WHERE is_active = 1 LIMIT 1`,
    );
    return fallback || null;
  }

  /** Uptime legivel a partir de acctstarttime (ex: 2h15m, 45m, 12s). */
  private formatRadiusUptime(acctStartTime: Date | string | null | undefined): string | undefined {
    if (!acctStartTime) return undefined;
    const start = new Date(acctStartTime);
    if (Number.isNaN(start.getTime())) return undefined;
    const totalSec = Math.max(0, Math.floor((Date.now() - start.getTime()) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}h${String(m).padStart(2, '0')}m`;
    if (m > 0) return `${m}m${String(s).padStart(2, '0')}s`;
    return `${s}s`;
  }

  /**
   * Profile sintetico a partir de radreply Huawei:
   * Output-Average-Rate = download (rede->cliente), Input-Average-Rate = upload (cliente->rede).
   */
  private async buildRadiusProfileFromReply(
    radiusUsername: string,
    providerSlug: string,
  ): Promise<string | undefined> {
    const rows = await this.dataSource.query(
      `SELECT attribute, value FROM \`provix_radius\`.\`radreply\`
       WHERE username = ?
         AND provider_slug = ?
         AND attribute IN (?, ?)
       ORDER BY id ASC`,
      [radiusUsername, providerSlug, HUAWEI_INPUT_AVERAGE_RATE, HUAWEI_OUTPUT_AVERAGE_RATE],
    );
    if (!rows?.length) return undefined;

    let downloadMbps: number | null = null;
    let uploadMbps: number | null = null;
    for (const row of rows) {
      const bps = Number(row.value);
      if (!Number.isFinite(bps) || bps < 0) continue;
      const mbps = bps / 1_000_000;
      if (row.attribute === HUAWEI_OUTPUT_AVERAGE_RATE) downloadMbps = mbps;
      if (row.attribute === HUAWEI_INPUT_AVERAGE_RATE) uploadMbps = mbps;
    }
    if (downloadMbps == null && uploadMbps == null) return undefined;

    const fmt = (n: number) => {
      const rounded = Math.round(n * 100) / 100;
      return Number.isInteger(rounded) ? String(rounded) : String(rounded);
    };
    return `${fmt(downloadMbps ?? 0)}M / ${fmt(uploadMbps ?? 0)}M`;
  }

  /**
   * Sessao ativa via FreeRADIUS (radacct/radreply).
   * Ignora radacct aberto sem accounting recente (fantasmas > 3h).
   * Bytes: acctoutputoctets -> bytes_in (download UI); acctinputoctets -> bytes_out (upload UI).
   */
  private async getRadiusActiveSession(
    slug: string,
    providerSlug: string,
    contractId: number | string,
    contract: { pppoe_username?: string; status?: string },
    nas: { id?: number | string; name?: string; type?: string; radius_mac_check?: boolean | number },
  ) {
    const radiusUsername = buildRadiusUsername(contract.pppoe_username!, providerSlug);
    const nasType = nas.type || 'radius_nas';

    const [onlineRow] = await this.dataSource.query(
      `SELECT
         radacctid, username, nasipaddress, nasportid, acctstarttime, acctstoptime,
         acctsessionid, acctsessiontime, acctinputoctets, acctoutputoctets,
         framedipaddress, framedipv6address, framedipv6prefix, delegatedipv6prefix,
         callingstationid, calledstationid, servicetype, framedprotocol
       FROM \`provix_radius\`.\`radacct\`
       WHERE username = ?
         AND provider_slug = ?
         AND acctstoptime IS NULL
         AND ${RADIUS_ACCT_NOT_STALE_SQL}
       ORDER BY radacctid DESC
       LIMIT 1`,
      [radiusUsername, providerSlug],
    );

    if (!onlineRow) {
      let boundMacOffline: string | null = null;
      try {
        boundMacOffline = await this.radiusService.getBoundMac(
          providerSlug,
          contract.pppoe_username!,
        );
      } catch {
        boundMacOffline = null;
      }

      const base = {
        online: false as const,
        username: contract.pppoe_username,
        contract_status: contract.status,
        nas_name: nas.name,
        nas_type: nasType,
        bound_mac: boundMacOffline || undefined,
        caller_id: boundMacOffline || undefined,
      };

      if (contract.status === 'suspended') {
        const profile = await this.buildRadiusProfileFromReply(
          radiusUsername,
          providerSlug,
        );
        return {
          ...base,
          profile: profile || 'suspenso',
          message: 'Cliente sem sessão PPPoE na NE20 — contrato suspenso',
        };
      }

      return {
        ...base,
        message: 'Cliente não possui sessão RADIUS ativa no momento',
      };
    }

    const profile = await this.buildRadiusProfileFromReply(
      radiusUsername,
      providerSlug,
    );
    const portLabel = formatHuaweiPortId(onlineRow.nasportid, onlineRow.radacctid);
    const callerId = normalizeMacAddress(onlineRow.callingstationid) || undefined;
    if (callerId) {
      await this.syncContractMacFromMikrotik(slug, contractId, callerId);
    }

    if (callerId && nas.radius_mac_check) {
      try {
        await this.radiusService.ensureMacBound(
          slug,
          contract.pppoe_username!,
          callerId,
        );
      } catch (e: any) {
        this.logger.warn(
          `Falha ao tentar vincular MAC no RADIUS: ${e.message}`,
        );
      }
    }

    // Contadores NAS: Input = do cliente (upload UI/bytes_out); Output = para o cliente (download UI/bytes_in)
    const bytesIn = this.parseTrafficBytes(onlineRow.acctoutputoctets);
    const bytesOut = this.parseTrafficBytes(onlineRow.acctinputoctets);

    let boundMac: string | null = null;
    try {
      boundMac = await this.radiusService.getBoundMac(
        providerSlug,
        contract.pppoe_username!,
      );
    } catch (e: any) {
      this.logger.warn(`Falha ao ler MAC vinculado: ${e.message}`);
    }

    return {
      online: true as const,
      username: contract.pppoe_username,
      contract_status: contract.status,
      ip_address: onlineRow.framedipaddress || undefined,
      ...(onlineRow.framedipv6address
        ? { ipv6_address: onlineRow.framedipv6address }
        : {}),
      ...(onlineRow.framedipv6prefix ? { ipv6_prefix: onlineRow.framedipv6prefix } : {}),
      ...(onlineRow.delegatedipv6prefix ? { ipv6_pd: onlineRow.delegatedipv6prefix } : {}),
      uptime: this.formatRadiusUptime(onlineRow.acctstarttime),
      caller_id: callerId,
      bound_mac: boundMac || undefined,
      interface: portLabel || onlineRow.nasportid || undefined,
      interface_name: portLabel || onlineRow.nasportid || undefined,
      nasportid_raw: onlineRow.nasportid || undefined,
      service: onlineRow.servicetype || onlineRow.framedprotocol || undefined,
      profile: profile || undefined,
      bytes_in: bytesIn,
      bytes_out: bytesOut,
      nas_name: nas.name,
      nas_type: nasType,
      session_id: onlineRow.acctsessionid || undefined,
    };
  }

  private nasCredentials(nas: any) {
    return {
      host: nas.host,
      port: nas.port || 8728,
      user: nas.username,
      password: this.decryptPassword(nas.password_encrypted),
    };
  }

  async getActiveSession(slug: string, contractId: number | string) {
    return this.withMacVendor(await this.loadActiveSession(slug, contractId));
  }

  private async loadActiveSession(slug: string, contractId: number | string) {
    const contract = await this.getContract(slug, contractId);

    if (!contract.pppoe_username) {
      return {
        online: false,
        username: null,
        contract_status: contract.status,
        message: 'Contrato sem login PPPoE configurado',
      };
    }

    // Decisao de branch: Mikrotik vs RADIUS (slug do JWT = providerSlug)
    const nasAny = await this.getNasForContractAnyType(slug, contract);
    if (nasAny?.type === 'radius_nas') {
      return this.getRadiusActiveSession(slug, slug, contractId, contract, nasAny);
    }

    const nas = await this.getNasForContract(slug, contract);
    if (!nas?.password_encrypted) {
      return {
        online: false,
        username: contract.pppoe_username,
        contract_status: contract.status,
        nas_type: nas?.type || 'mikrotik_api',
        message: 'NAS Mikrotik não configurado',
      };
    }

    const creds = this.nasCredentials(nas);
    const vpnOpts = mikrotikVpnOptionsFromNas(nas);
    const session = await this.mikrotikService.getActiveSession(
      creds.host,
      creds.port,
      creds.user,
      creds.password,
      contract.pppoe_username,
      vpnOpts,
    );

    if (session.online === false) {
      if (session.confirmed) {
        await this.closeOpenSessions(
          slug,
          contractId,
          'Consulta ao Mikrotik — sessao encerrada no roteador',
        );
      }
      const base = {
        online: false as const,
        username: contract.pppoe_username,
        contract_status: contract.status,
        nas_name: nas.name,
        nas_type: nas.type || 'mikrotik_api',
      };
      if (contract.status === 'suspended') {
        const last = await this.getLastOpenSession(slug, contractId);
        if (last) {
          return {
            ...base,
            profile: last.profile || 'suspenso',
            ip_address: last.ip_address,
            ipv6_address: last.ipv6_address || null,
            ipv6_prefix: last.ipv6_prefix || null,
            ipv6_pd: last.ipv6_pd || null,
            service: last.service,
            interface: last.interface_name || last.interface,
            interface_name: last.interface_name,
            caller_id: last.interface,
            message: 'Aguardando reconexão PPPoE no perfil de bloqueio',
          };
        }
      }
      return base;
    }

    const activeSession = session;

    await this.upsertActiveSession(slug, contractId, contract.pppoe_username, activeSession, nas.id);

    return {
      online: true,
      username: contract.pppoe_username,
      contract_status: contract.status,
      ip_address: activeSession.address || null,
      ipv6_address: activeSession.ipv6Address || null,
      ipv6_prefix: activeSession.ipv6Prefix || null,
      ipv6_pd: activeSession.ipv6Pd || null,
      uptime: activeSession.uptime || null,
      caller_id: activeSession.macAddress || null,
      interface: activeSession.interfaceName || activeSession.serverInterface || null,
      interface_name: activeSession.interfaceName || null,
      pppoe_server_interface: activeSession.serverInterface || null,
      service: activeSession.service || null,
      profile: activeSession.profile || null,
      bytes_in: this.parseTrafficBytes(activeSession.download),
      bytes_out: this.parseTrafficBytes(activeSession.upload),
      download_bps: activeSession.downloadBps || 0,
      upload_bps: activeSession.uploadBps || 0,
      nas_name: nas.name,
      nas_type: nas.type || 'mikrotik_api',
      session_id: activeSession.sessionId || null,
    };
  }

  async getRadiusLogs(slug: string, contractId: number | string, limit = 100) {
    const contract = await this.getContract(slug, contractId);
    if (!contract.pppoe_username) {
      return {
        applicable: false,
        message: 'Contrato sem login PPPoE configurado',
        logs: [],
        source: 'freeradius_radpostauth',
      };
    }
    const nas = await this.getNasForContractAnyType(slug, contract);
    if (nas?.type !== 'radius_nas') {
      return {
        applicable: false,
        message: 'NAS nao e do tipo RADIUS',
        logs: [],
        source: 'freeradius_radpostauth',
      };
    }

    const logs = await this.radiusService.getAuthLogs(
      slug,
      contract.pppoe_username,
      limit,
    );

    return {
      applicable: true,
      source: 'freeradius_radpostauth',
      mode: 'live',
      logs: logs || [],
    };
  }

  /**
   * Remove Calling-Station-Id do radcheck e limpa contracts.mac_address
   * para permitir nova autenticacao / auto-bind.
   */
  async unbindRadiusMac(slug: string, contractId: number | string) {
    const contract = await this.getContract(slug, contractId);
    if (!contract.pppoe_username) {
      throw new BadRequestException('Contrato sem login PPPoE configurado');
    }
    const nas = await this.getNasForContractAnyType(slug, contract);
    if (nas?.type !== 'radius_nas') {
      throw new BadRequestException('NAS nao e do tipo RADIUS');
    }

    await this.radiusService.unbindMac(slug, contract.pppoe_username);

    const s = this.schema(slug);
    await this.dataSource.query(
      `UPDATE \`${s}\`.\`contracts\`
       SET mac_address = NULL
       WHERE id = ?`,
      [contractId],
    );

    return {
      success: true,
      message:
        'MAC desvinculado. Reconecte o cliente PPPoE para autenticar e vincular o novo MAC.',
    };
  }

  /**
   * Encerrar sessao RADIUS ativa (Disconnect-Request) sem alterar contrato nem credenciais.
   * Equivalente a funcao do SGP de forcar renovacao rapida da sessao PPPoE.
   */
  async restartSession(
    slug: string,
    contractId: number | string,
    logContext?: { userId?: string; userName?: string; ipAddress?: string },
  ): Promise<{ success: boolean; message: string }> {
    const contract = await this.getContract(slug, contractId);
    if (!contract.pppoe_username) {
      throw new BadRequestException('Contrato sem login PPPoE configurado');
    }

    const nas = await this.getNasForContractAnyType(slug, contract);
    if (!nas) {
      throw new BadRequestException('Contrato sem NAS associado');
    }
    if (nas.type === 'mikrotik_api') {
      return this.restartMikrotikSession(slug, contractId, contract, nas, logContext);
    }
    if (nas.type !== 'radius_nas') {
      throw new BadRequestException('NAS sem forma de derrubar a sessao PPPoE');
    }

    let radiusSecret = '';
    if (nas.radius_secret) {
      try {
        radiusSecret = this.decryptPassword(nas.radius_secret);
      } catch {
        radiusSecret = String(nas.radius_secret);
      }
    }

    const coaHost = String(nas.radius_incoming_host || nas.host || '').trim();
    const result = await this.radiusService.restartSession(
      slug,
      contract.pppoe_username,
      String(nas.host || ''),
      radiusSecret,
      coaHost,
      await this.radiusService.getProviderCoaPort(slug),
    );

    if (result.success) {
      try {
        await this.activityLogsService.log(slug, {
          clientId: contract.client_id,
          contractId,
          application: 'provix',
          userId: logContext?.userId,
          userName: logContext?.userName,
          relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
          action: `Sessao PPPoE reiniciada (Disconnect-Request) — login ${contract.pppoe_username}`,
          ipAddress: logContext?.ipAddress,
        });
      } catch (e: any) {
        this.logger.warn(
          `activity_logs falhou ao registrar restart-session contrato=${contractId}: ${e?.message || e}`,
        );
      }
    }

    return result;
  }

  /**
   * Mikrotik API nao usa RADIUS. Derruba /ppp/active e fecha a sessao local.
   */
  private async restartMikrotikSession(
    slug: string,
    contractId: number | string,
    contract: { client_id?: number | string; pppoe_username: string },
    nas: {
      host: string;
      port?: number;
      username: string;
      password_encrypted?: string;
      connection_type?: string;
      vpn_tunnel_ip?: string | null;
    },
    logContext?: { userId?: string; userName?: string; ipAddress?: string },
  ): Promise<{ success: boolean; message: string }> {
    if (!nas.password_encrypted) {
      throw new BadRequestException('NAS Mikrotik nao configurado');
    }

    const creds = this.nasCredentials(nas);
    const vpnOpts = mikrotikVpnOptionsFromNas(nas);
    const before = await this.mikrotikService.getActiveSession(
      creds.host,
      creds.port,
      creds.user,
      creds.password,
      contract.pppoe_username,
      vpnOpts,
    );
    if (!before.online) {
      return { success: false, message: 'Cliente nao possui sessao PPPoE ativa no momento' };
    }

    await this.mikrotikService.disconnectSession(
      creds.host,
      creds.port,
      creds.user,
      creds.password,
      contract.pppoe_username,
      vpnOpts,
    );

    const after = await this.mikrotikService.getActiveSession(
      creds.host,
      creds.port,
      creds.user,
      creds.password,
      contract.pppoe_username,
      vpnOpts,
    );
    if (after.online) {
      return { success: false, message: 'Falha ao derrubar a sessao no Mikrotik' };
    }

    await this.dataSource.query(
      `
      UPDATE \`${this.schema(slug)}\`.\`pppoe_sessions\`
      SET disconnected_at = NOW(), disconnect_reason = 'Reinicio de sessao'
      WHERE contract_id = ? AND disconnected_at IS NULL
    `,
      [contractId],
    );

    try {
      await this.activityLogsService.log(slug, {
        clientId: contract.client_id,
        contractId,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
        action: `Sessao PPPoE derrubada no Mikrotik — login ${contract.pppoe_username}`,
        ipAddress: logContext?.ipAddress,
      });
    } catch (e: any) {
      this.logger.warn(
        `activity_logs falhou ao registrar restart-session mikrotik contrato=${contractId}: ${e?.message || e}`,
      );
    }

    return { success: true, message: 'Sessao PPPoE derrubada no Mikrotik' };
  }

  async getConnectionSnapshot(slug: string, contractId: number | string) {
    const contract = await this.getContract(slug, contractId);
    const schema = this.schema(slug);
    const [meta] = await this.dataSource.query(
      `
      SELECT
        ct.status,
        ct.pop_id,
        cl.id AS client_id,
        cl.name AS client_name,
        cl.cpf_cnpj,
        cl.phone,
        cl.whatsapp,
        cl.email,
        cl.address_street,
        cl.address_number,
        cl.address_complement,
        cl.address_neighborhood,
        cl.address_city,
        cl.address_state,
        cl.address_zip,
        cl.address_lat,
        cl.address_lng,
        sp.name AS plan_name,
        p.name AS pop_name,
        n.type AS nas_type,
        n.host AS nas_host,
        n.port AS nas_port,
        o.serial_number,
        o.slot,
        o.port AS pon,
        o.ont_id,
        o.last_signal,
        o.last_check,
        olt.name AS olt_name
      FROM \`${schema}\`.\`contracts\` ct
      JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
      LEFT JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${schema}\`.\`pops\` p ON p.id = ct.pop_id
      LEFT JOIN \`${schema}\`.\`nas\` n ON n.id = ct.nas_id
      LEFT JOIN \`${schema}\`.\`contract_onus\` o ON o.contract_id = ct.id
      LEFT JOIN \`${schema}\`.\`olts\` olt ON olt.id = o.olt_id
      WHERE ct.id = ?
      ORDER BY o.id DESC
      LIMIT 1
    `,
      [contractId],
    );

    let session: Record<string, unknown> | null = null;
    let online: boolean | null = null;
    try {
      session = await this.getActiveSession(slug, contractId);
      online = session?.online === true;
    } catch {
      online = null;
    }

    const situacao = String(meta?.status || contract.status || '');
    let diagnostico = 'Contrato ativo.';
    if (situacao === 'suspended') diagnostico = 'Contrato suspenso.';
    else if (situacao === 'cancelled') diagnostico = 'Contrato cancelado.';
    else if (situacao === 'inactive') diagnostico = 'Contrato inativo.';
    else if (online === true) diagnostico = 'Cliente online.';
    else if (online === false) diagnostico = 'Cliente offline.';
    else diagnostico = 'Nao foi possivel consultar a sessao.';

    const signal = meta?.last_signal == null ? null : Number(meta.last_signal);

    return {
      contract_id: Number(contractId),
      client_id: meta?.client_id ?? contract.client_id,
      client_name: meta?.client_name ?? null,
      cpf_cnpj: meta?.cpf_cnpj ?? null,
      plan_name: meta?.plan_name ?? null,
      situacao,
      online,
      pppoe_username: contract.pppoe_username,
      ip_address: session?.ip_address ?? null,
      ipv6_prefix: session?.ipv6_prefix ?? session?.ipv6_pd ?? null,
      mac: session?.caller_id ?? null,
      uptime: session?.uptime ?? null,
      download_bytes: session?.bytes_in ?? null,
      upload_bytes: session?.bytes_out ?? null,
      nas_type: meta?.nas_type ?? null,
      nas_host: meta?.nas_host ?? null,
      nas_port: meta?.nas_port ?? null,
      pop_id: meta?.pop_id ?? null,
      pop_name: meta?.pop_name ?? null,
      onu: {
        serial_number: meta?.serial_number ?? null,
        olt_name: meta?.olt_name ?? null,
        slot: meta?.slot ?? null,
        pon: meta?.pon ?? null,
        ont_id: meta?.ont_id ?? null,
        signal: Number.isFinite(signal) ? signal : null,
        measured_at: meta?.last_check ?? null,
      },
      phones: [meta?.phone, meta?.whatsapp].filter(Boolean),
      email: meta?.email ?? null,
      address: {
        street: meta?.address_street ?? null,
        number: meta?.address_number ?? null,
        complement: meta?.address_complement ?? null,
        neighborhood: meta?.address_neighborhood ?? null,
        city: meta?.address_city ?? null,
        state: meta?.address_state ?? null,
        zip: meta?.address_zip ?? null,
        lat: meta?.address_lat ?? null,
        lng: meta?.address_lng ?? null,
      },
      diagnostico,
    };
  }

  /**
   * Regrava radcheck/radreply do zero a partir do contrato atual
   * (login, senha, banda do plano). Nao envia Disconnect — a sessao
   * ativa continua; use restartSession se precisar forcar reconexao.
   */
  async resetRadiusCredential(
    slug: string,
    contractId: number | string,
    logContext?: { userId?: string; userName?: string; ipAddress?: string },
  ): Promise<{
    success: boolean;
    message: string;
    username: string;
    downloadMbps: number;
    uploadMbps: number;
    suspended: boolean;
    radcheck: Array<{ attribute: string; op: string; value: string }>;
    radreply: Array<{ attribute: string; op: string; value: string }>;
  }> {
    const contract = await this.getContract(slug, contractId);
    if (!contract.pppoe_username?.trim()) {
      throw new BadRequestException('Contrato sem login PPPoE configurado');
    }
    if (!contract.pppoe_password) {
      throw new BadRequestException('Contrato sem senha PPPoE configurada');
    }
    if (contract.status === 'cancelled') {
      throw new BadRequestException(
        'Contrato cancelado — credencial RADIUS nao deve ser recriada',
      );
    }

    const nas = await this.getNasForContractAnyType(slug, contract);
    if (!nas) {
      throw new BadRequestException('Contrato sem NAS associado');
    }
    if (nas.type !== 'radius_nas') {
      throw new BadRequestException(
        'Resetar RADIUS e especifico de NAS RADIUS. NAS Mikrotik API nao possui esta acao.',
      );
    }

    const [plan] = await this.dataSource.query(
      `SELECT download_mbps, upload_mbps FROM \`${this.schema(slug)}\`.\`service_plans\` WHERE id = ?`,
      [contract.service_plan_id],
    );
    const downloadMbps = Number(plan?.download_mbps || 0);
    const uploadMbps = Number(plan?.upload_mbps || 0);
    const suspended = contract.status === 'suspended';

    await this.radiusService.syncRadiusCredential(
      slug,
      String(nas.host || ''),
      contract.pppoe_username,
      contract.pppoe_password,
      downloadMbps,
      uploadMbps,
    );

    if (suspended) {
      const cidr =
        String(nas.radius_bloqueio_cidr || nas.blocking_pool || DEFAULT_BLOCKED_CIDR).trim() ||
        DEFAULT_BLOCKED_CIDR;
      await this.radiusService.setRadiusSuspendedState(
        slug,
        contract.pppoe_username,
        true,
        undefined,
        undefined,
        cidr,
        String(nas.host || ''),
      );
    }

    const snapshot = await this.radiusService.getRadiusCredentialSnapshot(
      slug,
      contract.pppoe_username,
      downloadMbps,
      uploadMbps,
    );

    try {
      await this.activityLogsService.log(slug, {
        clientId: contract.client_id,
        contractId,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: `Contrato #${String(contractId).slice(0, 8)}`,
        action: `Credencial RADIUS regravada (reset) — login ${snapshot.username}` +
          (suspended ? ' [suspenso 1/1]' : ` ${downloadMbps}/${uploadMbps} Mbps`),
        ipAddress: logContext?.ipAddress,
      });
    } catch (e: any) {
      this.logger.warn(
        `activity_logs falhou ao registrar reset-radius contrato=${contractId}: ${e?.message || e}`,
      );
    }

    const replySummary = snapshot.radreply
      .map((r) => `${r.attribute}=${r.value}`)
      .join(', ');
    const message = suspended
      ? `Credencial RADIUS regravada para ${snapshot.username} (contrato suspenso: banda 1/1). Sessao atual nao foi desconectada.`
      : `Credencial RADIUS regravada para ${snapshot.username} (${downloadMbps}/${uploadMbps} Mbps). ${replySummary || 'radreply atualizado'}. Sessao atual nao foi desconectada.`;

    return {
      success: true,
      message,
      username: snapshot.username,
      downloadMbps,
      uploadMbps,
      suspended,
      radcheck: snapshot.radcheck,
      radreply: snapshot.radreply,
    };
  }

  private parseTrafficBytes(value: string | number | undefined): number {
    if (value === undefined || value === null || value === '') return 0;
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  private async upsertActiveSession(
    slug: string,
    contractId: number | string,
    username: string,
    session: {
      address?: string;
      ipv6Address?: string | null;
      ipv6Prefix?: string | null;
      ipv6Pd?: string | null;
      macAddress?: string;
      interfaceName?: string;
      serverInterface?: string;
      service?: string;
      profile?: string;
      download?: string | number;
      upload?: string | number;
    },
    nasId: string,
  ) {
    const s = this.schema(slug);
    const [existing] = await this.dataSource.query(
      `SELECT id FROM \`${s}\`.\`pppoe_sessions\`
       WHERE contract_id = ? AND disconnected_at IS NULL
       ORDER BY connected_at DESC LIMIT 1`,
      [contractId],
    );

    const bytesIn = this.parseTrafficBytes(session.download);
    const bytesOut = this.parseTrafficBytes(session.upload);
    const hasDownload = session.download !== undefined && session.download !== null && String(session.download) !== '';
    const hasUpload = session.upload !== undefined && session.upload !== null && String(session.upload) !== '';
    const hasByteSample = hasDownload || hasUpload;
    const ipv6Prefix = session.ipv6Prefix || null;
    const ipv6Pd = session.ipv6Pd || null;

    if (!existing) {
      await this.dataSource.query(
        `INSERT INTO \`${s}\`.\`pppoe_sessions\`
          (contract_id, pppoe_username, nas_id, ip_address, ipv6_prefix, ipv6_pd, interface, interface_name, service, profile,
           connected_at, bytes_in, bytes_out)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?)`,
        [
          contractId,
          username,
          nasId,
          session.address || null,
          ipv6Prefix,
          ipv6Pd,
          session.macAddress || null,
          session.interfaceName || null,
          session.service || null,
          session.profile || null,
          bytesIn,
          bytesOut,
        ],
      );
    } else {
      await this.dataSource.query(
        `UPDATE \`${s}\`.\`pppoe_sessions\`
         SET bytes_in = IF(? = 1, ?, bytes_in),
             bytes_out = IF(? = 1, ?, bytes_out),
             ip_address = COALESCE(NULLIF(?, ''), ip_address),
             ipv6_prefix = COALESCE(?, ipv6_prefix),
             ipv6_pd = COALESCE(?, ipv6_pd),
             interface = COALESCE(?, interface),
             interface_name = COALESCE(?, interface_name),
             service = COALESCE(?, service), profile = COALESCE(?, profile)
         WHERE id = ?`,
        [
          hasByteSample ? 1 : 0,
          bytesIn,
          hasByteSample ? 1 : 0,
          bytesOut,
          session.address || null,
          ipv6Prefix,
          ipv6Pd,
          session.macAddress || null,
          session.interfaceName || null,
          session.service || null,
          session.profile || null,
          existing.id,
        ],
      );
    }

    // Persiste caller-id da sessao PPPoE ativa no contrato (fonte: Mikrotik)
    await this.syncContractMacFromMikrotik(slug, contractId, session.macAddress);
  }

  /** Grava contracts.mac_address a partir do caller-id do /ppp/active. */
  private async syncContractMacFromMikrotik(
    slug: string,
    contractId: number | string,
    macFromMikrotik?: string | null,
  ) {
    const mac = normalizeMacAddress(macFromMikrotik);
    if (!mac) return;
    const s = this.schema(slug);
    try {
      await this.dataSource.query(
        `UPDATE \`${s}\`.\`contracts\`
         SET mac_address = ?
         WHERE id = ?
           AND (mac_address IS NULL OR mac_address = '' OR mac_address != ?)`,
        [mac, contractId, mac],
      );
    } catch (e: any) {
      console.error(
        `[pppoe] Falha ao gravar MAC do Mikrotik no contrato ${contractId}: ${e?.message || e}`,
      );
    }
  }

  async syncLogs(slug: string, contractId: number | string) {
    const contract = await this.getContract(slug, contractId);
    if (!contract.pppoe_username) {
      return { synced: 0, message: 'Sem login PPPoE' };
    }

    const nasAny = await this.getNasForContractAnyType(slug, contract);
    if (nasAny?.type === 'radius_nas') {
      return {
        synced: 0,
        synced_ok: false,
        message:
          'RADIUS accounting e em tempo real (radacct) — nao precisa sincronizar',
      };
    }

    const nas = await this.getNasForContract(slug, contract);
    if (!nas?.password_encrypted) {
      return { synced: 0, message: 'NAS não configurado' };
    }

    const creds = this.nasCredentials(nas);
    let api: RouterOSAPI | null = null;
    let synced = 0;

    try {
      api = new RouterOSAPI({
        host: creds.host,
        port: creds.port,
        user: creds.user,
        password: creds.password,
        timeout: 10,
      });
      await api.connect();

      const logs = await api.write('/log/print');
      const filtered = (logs || [])
        .filter((log: any) => {
          const msg = (log.message || '').toLowerCase();
          const topics = (log.topics || '').toLowerCase();
          return (
            msg.includes(contract.pppoe_username.toLowerCase()) &&
            (topics.includes('ppp') || topics.includes('pppoe') || msg.includes('pppoe'))
          );
        })
        .slice(-200);

      for (const log of filtered) {
        const message: string = log.message || '';
        const lower = message.toLowerCase();
        if (
          !lower.includes('logged out') &&
          !lower.includes('disconnected') &&
          !lower.includes('terminated')
        ) {
          continue;
        }

        const reason = this.extractDisconnectReason(message);
        const [openSession] = await this.dataSource.query(
          `SELECT id, connected_at FROM \`${this.schema(slug)}\`.\`pppoe_sessions\`
           WHERE contract_id = ? AND disconnected_at IS NULL
           ORDER BY connected_at DESC LIMIT 1`,
          [contractId],
        );

        if (!openSession) continue;

        const disconnectedAt = this.parseMikrotikTime(log.time) || new Date();
        const connectedAt = new Date(openSession.connected_at);
        const durationSeconds = Math.max(
          0,
          Math.floor((disconnectedAt.getTime() - connectedAt.getTime()) / 1000),
        );

        await this.dataSource.query(
          `UPDATE \`${this.schema(slug)}\`.\`pppoe_sessions\` SET
            disconnected_at = ?,
            duration_seconds = ?,
            disconnect_reason = ?
           WHERE id = ?`,
          [disconnectedAt, durationSeconds || null, reason, openSession.id],
        );
        synced++;
      }

      return { synced, total_logs: filtered.length };
    } catch (err: any) {
      return { synced: 0, error: err.message };
    } finally {
      if (api) api.close();
    }
  }

  /**
   * Endpoint manual de emergencia/debug (por contrato). O cron de 5 min
   * chama pullMikrotikAuthLogsForNas diretamente, por NAS.
   */
  async pullMikrotikAuthLogs(slug: string, contractId: number | string) {
    const contract = await this.getContract(slug, contractId);
    const nas = await this.getNasForContractAnyType(slug, contract);
    if (!nas) {
      throw new BadRequestException('NAS nao encontrado para este contrato');
    }
    if (nas.type !== 'mikrotik_api') {
      throw new BadRequestException(
        'Busca de logs do Mikrotik disponivel apenas para NAS mikrotik_api',
      );
    }
    try {
      return await this.pullMikrotikAuthLogsForNas(slug, nas);
    } catch (err: any) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        err?.message || 'Falha ao buscar logs do Mikrotik',
      );
    }
  }

  /**
   * Captura logs PPP do Mikrotik (login/logout/failed) em pppoe_auth_logs.
   * Por NAS, cursor nas.mikrotik_last_log_id. NAO altera pppoe_sessions.
   *
   * Abre conexao propria para /log/print: listActivePppoeSessions ja abre e
   * fecha internamente; reutilizar exigiria refatorar o MikrotikService.
   * Segunda conexao curta isola falha de log da reconciliacao de sessoes.
   */
  async pullMikrotikAuthLogsForNas(
    slug: string,
    nas: {
      id: number | string;
      name?: string;
      host: string;
      port?: number;
      username: string;
      password_encrypted?: string;
      connection_type?: string;
      vpn_tunnel_ip?: string | null;
      mikrotik_last_log_id?: string | null;
      type?: string;
    },
  ): Promise<{
    captured: number;
    scanned: number;
    total_logs: number;
    last_log_id: string | null;
    message: string;
  }> {
    if (nas.type && nas.type !== 'mikrotik_api') {
      throw new Error(
        'Busca de logs do Mikrotik disponivel apenas para NAS mikrotik_api',
      );
    }
    if (!nas.password_encrypted) {
      throw new Error('NAS Mikrotik sem senha de API configurada');
    }

    const creds = this.nasCredentials(nas);
    const resolvedHost = this.mikrotikService.resolveConnectionHost(
      creds.host,
      mikrotikVpnOptionsFromNas(nas),
    );
    if (!resolvedHost) {
      throw new Error('Mikrotik VPN: IP do tunel nao configurado');
    }

    const [cursorRow] = await this.dataSource.query(
      `SELECT mikrotik_last_log_id FROM \`${this.schema(slug)}\`.\`nas\` WHERE id = ? LIMIT 1`,
      [nas.id],
    );
    const lastIdRaw = String(
      cursorRow?.mikrotik_last_log_id || nas.mikrotik_last_log_id || '',
    ).trim();

    let api: RouterOSAPI | null = null;
    try {
      api = new RouterOSAPI({
        host: resolvedHost,
        port: creds.port,
        user: creds.user,
        password: creds.password,
        timeout: 15,
      });
      await api.connect();

      const logs = await api.write('/log/print', ['?topics~"ppp"']);
      const lastIdNum = this.mikrotikLogIdToNumber(lastIdRaw);
      const bufferMaxNum = (logs || []).reduce((max: number, log: any) => {
        const n = this.mikrotikLogIdToNumber(log['.id'] || log.id);
        return n > max ? n : max;
      }, -1);
      const rotated = lastIdNum >= 0 && bufferMaxNum >= 0 && bufferMaxNum < lastIdNum;

      const newLogs = (logs || []).filter((log: any) => {
        const idNum = this.mikrotikLogIdToNumber(log['.id'] || log.id);
        if (idNum < 0) return !lastIdRaw;
        if (!lastIdRaw || rotated) return true;
        return idNum > lastIdNum;
      });

      const clientByLogin = await this.loadPppoeClientNameMap(slug);
      let captured = 0;
      let newestId = lastIdRaw;
      let newestNum = lastIdNum;

      for (const log of newLogs) {
        const event = this.classifyMikrotikPppLog(log);
        const idStr = String(log['.id'] || log.id || '').trim();
        const idNum = this.mikrotikLogIdToNumber(idStr);
        if (idNum > newestNum) {
          newestNum = idNum;
          newestId = idStr;
        }
        if (!event) continue;

        await this.dataSource.query(
          `INSERT INTO \`${this.schema(slug)}\`.\`pppoe_auth_logs\`
            (nas_id, nas_name, username, client_name, event_type, ip_address,
             caller_id, failure_reason, duration_seconds, bytes_in, bytes_out, event_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            nas.id,
            nas.name,
            event.username,
            clientByLogin.get(event.username) || null,
            event.eventType,
            event.ipAddress,
            event.callerId,
            event.failureReason,
            event.durationSeconds,
            event.bytesIn ?? 0,
            event.bytesOut ?? 0,
            event.eventAt,
          ],
        );
        captured++;
      }

      if (newestId && newestId !== lastIdRaw) {
        await this.dataSource.query(
          `UPDATE \`${this.schema(slug)}\`.\`nas\`
           SET mikrotik_last_log_id = ? WHERE id = ?`,
          [newestId, nas.id],
        );
      }

      return {
        captured,
        scanned: newLogs.length,
        total_logs: (logs || []).length,
        last_log_id: newestId || lastIdRaw || null,
        message:
          captured > 0
            ? `${captured} evento(s) gravado(s) em Logs de Autenticacao`
            : 'Nenhum evento PPP novo no log do Mikrotik',
      };
    } catch (err: any) {
      if (err instanceof BadRequestException) throw err;
      throw new Error(err?.message || 'Falha ao buscar logs do Mikrotik');
    } finally {
      if (api) api.close();
    }
  }

  private mikrotikLogIdToNumber(id: string): number {
    const raw = String(id || '').trim().replace(/^\*/, '');
    if (!raw) return -1;
    const n = parseInt(raw, 16);
    return Number.isFinite(n) ? n : -1;
  }

  private parseMikrotikLogTime(timeStr: string): Date {
    const parsed = this.parseMikrotikTime(timeStr);
    if (parsed) return parsed;
    const clock = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
    if (clock) {
      const d = new Date();
      d.setHours(Number(clock[1]), Number(clock[2]), Number(clock[3]), 0);
      return d;
    }
    const md = String(timeStr || '')
      .trim()
      .match(/^(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2}):(\d{2})$/);
    if (md) {
      const d = new Date();
      d.setMonth(Number(md[1]) - 1, Number(md[2]));
      d.setHours(Number(md[3]), Number(md[4]), Number(md[5]), 0);
      return d;
    }
    return new Date();
  }

  private async loadPppoeClientNameMap(slug: string): Promise<Map<string, string>> {
    const rows = await this.dataSource.query(
      `SELECT c.pppoe_username AS username, cl.name AS client_name
       FROM \`${this.schema(slug)}\`.\`contracts\` c
       LEFT JOIN \`${this.schema(slug)}\`.\`clients\` cl ON cl.id = c.client_id
       WHERE c.pppoe_username IS NOT NULL AND c.pppoe_username <> ''`,
    );
    const map = new Map<string, string>();
    for (const row of rows || []) {
      const login = String(row.username || '').trim();
      if (login) map.set(login, String(row.client_name || '').trim() || login);
    }
    return map;
  }

  private classifyMikrotikPppLog(log: {
    message?: string;
    time?: string;
  }): {
    username: string;
    eventType: 'login' | 'logout' | 'failed';
    ipAddress: string | null;
    callerId: string | null;
    failureReason: string | null;
    durationSeconds: number | null;
    bytesIn: number | null;
    bytesOut: number | null;
    eventAt: Date;
  } | null {
    const message = String(log.message || '').trim();
    if (!message) return null;
    const lower = message.toLowerCase();
    const eventAt = this.parseMikrotikLogTime(String(log.time || ''));
    const ifaceUser = message.match(/<pppoe-([^>]+)>/i)?.[1]?.trim() || '';
    const failedUser = message.match(/user\s+(\S+)\s+authentication failed/i)?.[1]?.trim() || '';

    if (lower.includes('authentication failed')) {
      const username = failedUser || ifaceUser;
      if (!username) return null;
      return {
        username,
        eventType: 'failed',
        ipAddress: null,
        callerId: null,
        failureReason: 'Falha de autenticacao',
        durationSeconds: null,
        bytesIn: null,
        bytesOut: null,
        eventAt,
      };
    }

    const loggedIn = message.match(/^(\S+)\s+logged in,\s*(\S+)/i);
    if (loggedIn) {
      return {
        username: loggedIn[1],
        eventType: 'login',
        ipAddress: loggedIn[2] === '0.0.0.0' ? null : loggedIn[2],
        callerId: null,
        failureReason: null,
        durationSeconds: null,
        bytesIn: null,
        bytesOut: null,
        eventAt,
      };
    }

    const loggedOut = message.match(/^(\S+)\s+logged out(?:,\s*(.*))?/i);
    if (loggedOut) {
      const rest = String(loggedOut[2] || '').trim();
      const nums = rest.split(/[\s,]+/).filter(Boolean);
      const asInt = (v?: string) => {
        if (v == null || v === '') return null;
        if (/^\d+:\d+/.test(v)) {
          const parts = v.split(':').map(Number);
          if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
          if (parts.length === 2) return parts[0] * 60 + parts[1];
        }
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };
      return {
        username: loggedOut[1],
        eventType: 'logout',
        ipAddress: null,
        callerId: null,
        failureReason: null,
        durationSeconds: asInt(nums[0]),
        bytesIn: asInt(nums[1]),
        bytesOut: asInt(nums[2]),
        eventAt,
      };
    }

    if (lower.includes('terminating') || lower.includes('disconnected')) {
      const username = ifaceUser || failedUser;
      if (!username) return null;
      const reasonMatch = message.match(/terminating\.\.\.\s*-\s*(.+)$/i);
      const reason = reasonMatch
        ? this.extractDisconnectReason(reasonMatch[1])
        : this.extractDisconnectReason(message);
      return {
        username,
        eventType: 'logout',
        ipAddress: null,
        callerId: null,
        failureReason: reason,
        durationSeconds: null,
        bytesIn: null,
        bytesOut: null,
        eventAt,
      };
    }

    return null;
  }

  async recordSuspensionSession(
    slug: string,
    contractId: number | string,
    pppoeUsername: string,
    nas: {
      id: string;
      host: string;
      port: number;
      username: string;
      connection_type?: string;
      vpn_tunnel_ip?: string | null;
    },
    password: string,
  ) {
    await new Promise((resolve) => setTimeout(resolve, 2000));

    let blockingIp: string | null = null;
    let service: string | null = null;
    let iface: string | null = null;
    try {
      const active = await this.mikrotikService.getActiveSession(
        nas.host,
        nas.port || 8728,
        nas.username,
        password,
        pppoeUsername,
        mikrotikVpnOptionsFromNas(nas),
      );
      if (active.online) {
        blockingIp = active.address || null;
        service = active.service || null;
        iface = active.macAddress || null;
      }
    } catch {
      /* sessão pode ainda não ter reconectado */
    }

    const s = this.schema(slug);
    const [openSession] = await this.dataSource.query(
      `SELECT id, connected_at, profile FROM \`${s}\`.\`pppoe_sessions\`
       WHERE contract_id = ? AND disconnected_at IS NULL
       ORDER BY connected_at DESC LIMIT 1`,
      [contractId],
    );

    if (openSession && openSession.profile !== 'suspenso') {
      const connectedAt = new Date(openSession.connected_at);
      const durationSeconds = Math.max(
        0,
        Math.floor((Date.now() - connectedAt.getTime()) / 1000),
      );
      await this.dataSource.query(
        `UPDATE \`${s}\`.\`pppoe_sessions\` SET
          disconnected_at = NOW(),
          duration_seconds = ?,
          disconnect_reason = 'Suspensão manual'
         WHERE id = ?`,
        [durationSeconds, openSession.id],
      );
    } else if (openSession?.profile === 'suspenso') {
      if (blockingIp) {
        await this.dataSource.query(
          `UPDATE \`${s}\`.\`pppoe_sessions\` SET ip_address = ?, interface = COALESCE(?, interface), service = COALESCE(?, service) WHERE id = ?`,
          [blockingIp, iface, service, openSession.id],
        );
      }
      return;
    }

    await this.dataSource.query(
      `INSERT INTO \`${s}\`.\`pppoe_sessions\`
        (contract_id, pppoe_username, nas_id, ip_address, interface, service, profile,
         connected_at, disconnect_reason, bytes_in, bytes_out)
       VALUES (?, ?, ?, ?, ?, ?, 'suspenso', NOW(), 'Contrato suspenso', 0, 0)`,
      [contractId, pppoeUsername, nas.id, blockingIp, iface, service],
    );
  }

  async recordReactivationSession(
    slug: string,
    contractId: number | string,
    reason = 'Reativação manual',
  ) {
    const s = this.schema(slug);
    const [blockSession] = await this.dataSource.query(
      `SELECT id, connected_at FROM \`${s}\`.\`pppoe_sessions\`
       WHERE contract_id = ? AND disconnected_at IS NULL AND profile = 'suspenso'
       ORDER BY connected_at DESC LIMIT 1`,
      [contractId],
    );

    if (!blockSession) return;

    const connectedAt = new Date(blockSession.connected_at);
    const durationSeconds = Math.max(
      0,
      Math.floor((Date.now() - connectedAt.getTime()) / 1000),
    );

    await this.dataSource.query(
      `UPDATE \`${s}\`.\`pppoe_sessions\` SET
        disconnected_at = NOW(),
        duration_seconds = ?,
        disconnect_reason = ?
       WHERE id = ?`,
      [durationSeconds, reason, blockSession.id],
    );
  }

  private async getLastOpenSession(slug: string, contractId: number | string) {
    const [row] = await this.dataSource.query(
      `SELECT ip_address, ipv6_prefix, ipv6_pd, interface, interface_name, service, profile
       FROM \`${this.schema(slug)}\`.\`pppoe_sessions\`
       WHERE contract_id = ? AND disconnected_at IS NULL
       ORDER BY connected_at DESC LIMIT 1`,
      [contractId],
    );
    return row || null;
  }

  private async closeOpenSession(slug: string, sessionId: number, reason: string) {
    const s = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT connected_at FROM \`${s}\`.\`pppoe_sessions\` WHERE id = ? LIMIT 1`,
      [sessionId],
    );
    if (!row) return;

    const connectedAt = new Date(row.connected_at);
    const durationSeconds = Math.max(
      0,
      Math.floor((Date.now() - connectedAt.getTime()) / 1000),
    );

    await this.dataSource.query(
      `UPDATE \`${s}\`.\`pppoe_sessions\`
       SET disconnected_at = NOW(),
           duration_seconds = ?,
           disconnect_reason = ?
       WHERE id = ? AND disconnected_at IS NULL`,
      [durationSeconds, reason, sessionId],
    );
  }

  /** Fecha sessoes PPPoE abertas no banco apos cancelamento do contrato. */
  async closeOpenSessionsOnCancel(slug: string, contractId: number | string) {
    await this.closeOpenSessions(slug, contractId, 'Contrato cancelado');
  }

  private async closeOpenSessions(
    slug: string,
    contractId: number | string,
    reason: string,
  ) {
    const openSessions = await this.dataSource.query(
      `SELECT id FROM \`${this.schema(slug)}\`.\`pppoe_sessions\`
       WHERE contract_id = ? AND disconnected_at IS NULL`,
      [contractId],
    );
    for (const row of openSessions) {
      await this.closeOpenSession(slug, row.id, reason);
    }
  }

  async enforceAllSuspendedForAllProviders(): Promise<void> {
    await this.runMikrotikSuspensionSync(() => this.enforceSuspendedForAllProvidersNow());
  }

  /**
   * Contratos pagos nos ultimos 20 minutos que ainda estao no IP de bloqueio.
   * Roda fora da fila da varredura geral: essa fila percorre todos os NAS e
   * atrasou a troca de IP do Joaquim (contrato 385) em 8 minutos.
   * Sem pagamento recente, nao abre conexao com roteador.
   */
  async releaseRecentlyPaidBlockSessions(): Promise<void> {
    const providers = await this.dataSource.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
    );
    for (const provider of providers) {
      const slug = String(provider.slug || '');
      if (!/^[a-z0-9-]+$/.test(slug)) continue;
      const s = this.schema(slug);
      let nasIds: Array<{ id: number | string }> = [];
      try {
        nasIds = await this.dataSource.query(
          `SELECT DISTINCT c.nas_id AS id
           FROM \`${s}\`.\`contracts\` c
           INNER JOIN \`${s}\`.\`nas\` n
             ON n.id = c.nas_id AND n.is_active = 1 AND n.type = 'mikrotik_api'
           INNER JOIN (
             SELECT s.contract_id
             FROM \`${s}\`.\`pppoe_sessions\` s
             WHERE s.disconnected_at IS NULL
               AND (
                 LOWER(IFNULL(s.profile, '')) = ?
                 OR IFNULL(s.ip_address, '') LIKE '10.24.%'
               )
             UNION
             SELECT al.contract_id
             FROM \`${s}\`.\`activity_logs\` al
             WHERE al.contract_id IS NOT NULL
               AND al.created_at >= DATE_SUB(NOW(), INTERVAL 20 MINUTE)
               AND al.action LIKE 'Contrato reativado%'
           ) hit ON hit.contract_id = c.id
           WHERE c.status = 'active'
             AND c.deleted_at IS NULL`,
          [MIKROTIK_SUSPENDED_PROFILE],
        );
      } catch (err: any) {
        this.logger.error(
          `${slug}: falha ao listar contratos pagos ainda bloqueados — ${err?.message || err}`,
        );
        continue;
      }
      if (!nasIds.length) continue;

      const nasList = await this.dataSource.query(
        `SELECT id, name, host, port, username, password_encrypted, connection_type, vpn_tunnel_ip
         FROM \`${s}\`.\`nas\`
         WHERE id IN (${nasIds.map(() => '?').join(',')})
           AND is_active = 1
           AND type = 'mikrotik_api'`,
        nasIds.map((row) => row.id),
      );
      for (const nas of nasList) {
        if (!nas.password_encrypted) continue;
        try {
          await this.releaseActiveContractsStillBlockedOnNas(
            slug,
            nas,
            this.nasCredentials(nas),
            mikrotikVpnOptionsFromNas(nas),
          );
        } catch (err: any) {
          this.logger.error(
            `${slug} NAS ${nas.name || nas.id}: falha ao liberar IP apos baixa — ${err?.message || err}`,
          );
        }
      }
    }
  }

  private runMikrotikSuspensionSync<T>(work: () => Promise<T>): Promise<T> {
    const run = this.mikrotikSuspensionTail.then(work, work);
    this.mikrotikSuspensionTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async enforceSuspendedForAllProvidersNow(): Promise<void> {
    const providers = await this.dataSource.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
    );
    for (const provider of providers) {
      const slug = String(provider.slug);
      const s = this.schema(slug);
      const nasList = await this.dataSource.query(
        `SELECT id, name, host, port, username, password_encrypted, connection_type, vpn_tunnel_ip
         FROM \`${s}\`.\`nas\`
         WHERE is_active = 1 AND type = 'mikrotik_api'`,
      );
      for (const nas of nasList) {
        if (!nas.password_encrypted) continue;
        try {
          await this.alignMikrotikSuspension(
            slug,
            nas,
            this.nasCredentials(nas),
            mikrotikVpnOptionsFromNas(nas),
          );
        } catch (err: any) {
          this.logger.error(
            `${slug} NAS ${nas.name || nas.id}: falha ao alinhar suspensao PPPoE — ${err?.message || err}`,
          );
        }
      }
      try {
        await this.alignRadiusSessionsForProvider(slug);
      } catch (err: any) {
        this.logger.error(
          `${slug}: falha ao alinhar sessao RADIUS — ${err?.message || err}`,
        );
      }
    }
  }

  /**
   * Contrato active ainda no IP de bloqueio, ou suspenso ainda no IP de navegacao.
   * O Disconnect sai pelo relay no FreeRADIUS: a NE20 nao responde pacote vindo do pod.
   */
  private async alignRadiusSessionsForProvider(slug: string): Promise<void> {
    if (!/^[a-z0-9-]+$/.test(slug)) return;
    const s = this.schema(slug);
    const rows = await this.dataSource.query(
      `SELECT c.id, c.client_id, c.status, c.pppoe_username,
              n.host, n.radius_incoming_host, n.radius_secret, n.radius_bloqueio_cidr,
              r.acctsessionid, r.nasipaddress, r.framedipaddress
       FROM \`${s}\`.\`contracts\` c
       INNER JOIN \`${s}\`.\`nas\` n
         ON n.id = c.nas_id AND n.is_active = 1 AND n.type = 'radius_nas'
       INNER JOIN (
         SELECT username, MAX(radacctid) AS radacctid
         FROM \`provix_radius\`.\`radacct\`
         WHERE provider_slug = ?
           AND acctstoptime IS NULL
           AND COALESCE(acctupdatetime, acctstarttime) > DATE_SUB(NOW(), INTERVAL ? HOUR)
         GROUP BY username
       ) last ON last.username = c.pppoe_username
       INNER JOIN \`provix_radius\`.\`radacct\` r ON r.radacctid = last.radacctid
       WHERE c.deleted_at IS NULL
         AND c.status IN ('active', 'suspended')
         AND c.pppoe_username IS NOT NULL
         AND TRIM(c.pppoe_username) <> ''`,
      [slug, RADIUS_ACTIVE_SESSION_MAX_STALE_HOURS],
    );
    if (!rows?.length) return;

    const coaPort = await this.radiusService.getProviderCoaPort(slug);
    const seen = new Set<string>();
    let acted = 0;

    for (const row of rows) {
      if (acted >= 40) break;
      const login = String(row.pppoe_username || '').trim();
      if (!login || seen.has(login.toLowerCase())) continue;
      const ip = String(row.framedipaddress || '').trim();
      if (!this.isIpv4(ip) || ip === '0.0.0.0' || ip === '255.255.255.255') continue;
      const cidr = String(row.radius_bloqueio_cidr || DEFAULT_BLOCKED_CIDR).trim() || DEFAULT_BLOCKED_CIDR;
      const onBlock = this.ipInCidr(ip, cidr);
      const status = String(row.status || '');
      const shouldDrop = (status === 'active' && onBlock) || (status === 'suspended' && !onBlock);
      if (!shouldDrop) continue;

      const [fresh] = await this.dataSource.query(
        `/* maxscale route to master */
         SELECT status FROM \`${s}\`.\`contracts\` WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [row.id],
      );
      const freshStatus = String(fresh?.status || '');
      const still = (freshStatus === 'active' && onBlock) || (freshStatus === 'suspended' && !onBlock);
      if (!still) continue;

      seen.add(login.toLowerCase());
      let secret = '';
      if (row.radius_secret) {
        try {
          secret = this.decryptPassword(String(row.radius_secret));
        } catch {
          secret = String(row.radius_secret);
        }
      }
      const coaHost = String(row.radius_incoming_host || row.host || '').trim();
      const result = await this.radiusService.sendDisconnectRequest(
        coaHost,
        secret,
        login,
        slug,
        {
          acctSessionId: row.acctsessionid,
          nasIpAddress: row.nasipaddress || row.host,
        },
        coaPort,
      );
      acted += 1;
      if (!result.success) {
        this.logger.warn(
          `${slug} ${login}: sessao RADIUS ${ip} nao encerrada — ${result.message || result.code || 'sem resposta'}`,
        );
        continue;
      }

      const action = freshStatus === 'active'
        ? 'Sessao de bloqueio encerrada no RADIUS — cliente deve reconectar no IP do plano'
        : 'Sessao de navegacao encerrada no RADIUS — cliente deve reconectar no IP de bloqueio';
      this.logger.warn(`${slug} NAS RADIUS: ${login} ${ip} encerrada (${freshStatus})`);
      try {
        await this.activityLogsService.log(slug, {
          clientId: row.client_id,
          contractId: row.id,
          application: 'provix',
          userName: 'Sistema',
          relatedObject: `Contrato #${row.id}`,
          action,
        });
      } catch {
        /* log nao bloqueia a queda da sessao */
      }
    }
  }

  private isIpv4(ip: string): boolean {
    return this.ipv4ToInt(ip) != null;
  }

  private ipv4ToInt(ip: string): number | null {
    const parts = String(ip || '').split('.');
    if (parts.length !== 4) return null;
    let value = 0;
    for (const part of parts) {
      if (!/^\d{1,3}$/.test(part)) return null;
      const octet = Number(part);
      if (octet > 255) return null;
      value = ((value << 8) + octet) >>> 0;
    }
    return value;
  }

  private ipInCidr(ip: string, cidr: string): boolean {
    const [base, bitsRaw] = String(cidr || '').split('/');
    const bits = Number(bitsRaw);
    const ipNum = this.ipv4ToInt(ip);
    const baseNum = this.ipv4ToInt(base);
    if (ipNum == null || baseNum == null || !Number.isInteger(bits) || bits < 0 || bits > 32) {
      return false;
    }
    if (bits === 0) return true;
    const mask = bits === 32 ? 0xffffffff : ((0xffffffff << (32 - bits)) >>> 0);
    return (ipNum & mask) === (baseNum & mask);
  }

  private async alignMikrotikSuspension(
    slug: string,
    nas: { id: number | string; name?: string },
    creds: { host: string; port: number; user: string; password: string },
    vpnOpts: ReturnType<typeof mikrotikVpnOptionsFromNas>,
  ): Promise<void> {
    await this.enforceSuspendedContractsOnNas(slug, nas, creds, vpnOpts);
    await this.releaseActiveContractsStillBlockedOnNas(slug, nas, creds, vpnOpts);
  }

  private async enforceSuspendedContractsOnNas(
    slug: string,
    nas: { id: number | string; name?: string },
    creds: { host: string; port: number; user: string; password: string },
    vpnOpts: ReturnType<typeof mikrotikVpnOptionsFromNas>,
  ): Promise<void> {
    const suspendedContracts = await this.dataSource.query(
      `SELECT id, client_id, pppoe_username
       FROM \`${this.schema(slug)}\`.\`contracts\`
       WHERE nas_id = ?
         AND status = 'suspended'
         AND pppoe_username IS NOT NULL
         AND TRIM(pppoe_username) != ''`,
      [nas.id],
    );
    if (suspendedContracts.length === 0) return;

    const remediations = await this.mikrotikService.enforceSuspendedSecrets(
      creds.host,
      creds.port,
      creds.user,
      creds.password,
      suspendedContracts.map((row: { pppoe_username: string }) => row.pppoe_username),
      vpnOpts,
      async (login) => {
        const statuses = await this.loginContractStatuses(slug, nas.id, login);
        return statuses.includes('suspended') && !statuses.includes('active');
      },
    );
    const remediado = remediations.filter((row) => row.changed || row.dropped);
    if (remediado.length === 0) return;

    this.logger.warn(
      `${slug} NAS ${nas.name || nas.id}: bloqueio reaplicado em ${remediado.length} contrato(s) suspenso(s)` +
        ` (${remediado
          .slice(0, 8)
          .map((row) => row.login)
          .join(', ')})`,
    );

    const byLogin = new Map<string, { id: number; client_id: number; pppoe_username: string }>(
      suspendedContracts.map((row: { id: number; client_id: number; pppoe_username: string }) => [
        String(row.pppoe_username).trim().toLowerCase(),
        row,
      ]),
    );
    for (const item of remediado) {
      const contract = byLogin.get(String(item.login).trim().toLowerCase());
      if (!contract) continue;
      try {
        await this.activityLogsService.log(slug, {
          clientId: contract.client_id,
          contractId: contract.id,
          application: 'provix',
          userName: 'Sistema',
          relatedObject: `Contrato #${contract.id}`,
          action: item.dropped
            ? 'Bloqueio reaplicado no Mikrotik — sessao de navegacao derrubada'
            : 'Bloqueio reaplicado no Mikrotik — profile suspenso restaurado',
        });
      } catch {
        /* log nao bloqueia remediacao */
      }
    }
  }

  /**
   * Le o status no primario. O readwritesplit pode devolver a replica atrasada
   * e fazer o scheduler rebloquear um contrato que acabou de ser pago.
   */
  private async loginContractStatuses(
    slug: string,
    nasId: number | string,
    login: string,
  ): Promise<string[]> {
    const rows = await this.dataSource.query(
      `/* maxscale route to master */
       SELECT status
       FROM \`${this.schema(slug)}\`.\`contracts\`
       WHERE nas_id = ?
         AND deleted_at IS NULL
         AND LOWER(TRIM(pppoe_username)) = LOWER(?)`,
      [nasId, login],
    );
    return rows.map((row: { status?: string }) => String(row.status || ''));
  }

  /**
   * Contrato active com secret ainda em `suspenso`, ou sessao aberta no IP de bloqueio.
   * Cobre a corrida em que a baixa libera o banco e o scheduler devolve o profile suspenso.
   */
  private async releaseActiveContractsStillBlockedOnNas(
    slug: string,
    nas: { id: number | string; name?: string },
    creds: { host: string; port: number; user: string; password: string },
    vpnOpts: ReturnType<typeof mikrotikVpnOptionsFromNas>,
  ): Promise<void> {
    const s = this.schema(slug);
    const contracts = await this.dataSource.query(
      `SELECT c.id, c.client_id, c.pppoe_username,
              sp.name AS plan_name, sp.mikrotik_profile, sp.download_mbps, sp.upload_mbps
       FROM \`${s}\`.\`contracts\` c
       INNER JOIN (
         SELECT s.contract_id
         FROM \`${s}\`.\`pppoe_sessions\` s
         WHERE s.disconnected_at IS NULL
           AND (
             LOWER(IFNULL(s.profile, '')) = ?
             OR IFNULL(s.ip_address, '') LIKE '10.24.%'
           )
         UNION
         SELECT al.contract_id
         FROM \`${s}\`.\`activity_logs\` al
         WHERE al.contract_id IS NOT NULL
           AND al.created_at >= DATE_SUB(NOW(), INTERVAL 20 MINUTE)
           AND al.action LIKE 'Contrato reativado%'
       ) hit ON hit.contract_id = c.id
       LEFT JOIN \`${s}\`.\`service_plans\` sp ON sp.id = c.service_plan_id
       WHERE c.nas_id = ?
         AND c.status = 'active'
         AND c.deleted_at IS NULL
         AND c.pppoe_username IS NOT NULL
         AND TRIM(c.pppoe_username) <> ''`,
      [MIKROTIK_SUSPENDED_PROFILE, nas.id],
    );
    if (contracts.length === 0) return;

    const byLogin = new Map<string, { id: number; client_id: number; pppoe_username: string }>();
    const targets = contracts.map(
      (row: {
        id: number;
        client_id: number;
        pppoe_username: string;
        plan_name?: string | null;
        mikrotik_profile?: string | null;
        download_mbps?: number | null;
        upload_mbps?: number | null;
      }) => {
        const login = String(row.pppoe_username).trim();
        byLogin.set(login.toLowerCase(), {
          id: row.id,
          client_id: row.client_id,
          pppoe_username: login,
        });
        const profile = String(row.mikrotik_profile || '').trim()
          || this.mikrotikService.resolvePlanProfile(row.plan_name || 'default');
        return {
          login,
          profile,
          rateLimit: buildMikrotikRateLimit(Number(row.download_mbps || 0), Number(row.upload_mbps || 0)),
        };
      },
    );

    const restored = await this.mikrotikService.restoreReleasedSecrets(
      creds.host,
      creds.port,
      creds.user,
      creds.password,
      targets,
      vpnOpts,
      async (login) => {
        const statuses = await this.loginContractStatuses(slug, nas.id, login);
        return statuses.includes('active') && !statuses.includes('suspended');
      },
    );
    const liberados = restored.filter((row) => row.restored || row.dropped);
    if (liberados.length === 0) return;

    this.logger.warn(
      `${slug} NAS ${nas.name || nas.id}: perfil do plano restaurado em ${liberados.length} contrato(s) ativo(s)` +
        ` (${liberados
          .slice(0, 8)
          .map((row) => row.login)
          .join(', ')})`,
    );

    for (const item of liberados) {
      const contract = byLogin.get(String(item.login).trim().toLowerCase());
      if (!contract) continue;
      try {
        await this.dataSource.query(
          `UPDATE \`${s}\`.\`contracts\`
           SET mikrotik_synced = 1, mikrotik_sync_error = NULL
           WHERE id = ? AND status = 'active'`,
          [contract.id],
        );
      } catch (err: any) {
        this.logger.error(
          `${slug}: falha ao limpar sync do contrato ${contract.id}: ${err?.message || err}`,
        );
      }
      if (item.dropped) {
        try {
          await this.recordReactivationSession(
            slug,
            contract.id,
            'Sessão de bloqueio encerrada — contrato ativo',
          );
        } catch (err: any) {
          this.logger.error(
            `${slug}: falha ao encerrar sessao de bloqueio do contrato ${contract.id}: ${err?.message || err}`,
          );
        }
      }
      try {
        await this.activityLogsService.log(slug, {
          clientId: contract.client_id,
          contractId: contract.id,
          application: 'provix',
          userName: 'Sistema',
          relatedObject: `Contrato #${contract.id}`,
          action: item.restored
            ? 'Perfil do plano restaurado no Mikrotik — contrato ativo estava com profile suspenso'
            : 'Sessao de bloqueio derrubada no Mikrotik — contrato ativo ainda estava no IP de bloqueio',
        });
      } catch {
        /* log nao bloqueia a liberacao */
      }
    }
  }

  /**
   * Reconcilia pppoe_sessions de um NAS com /ppp/active/print do Mikrotik.
   * Usado pelo scheduler periodico (modulo 57).
   */
  async reconcileNasSessions(
    slug: string,
    nas: {
      id: number | string;
      name?: string;
      host: string;
      port?: number;
      username: string;
      password_encrypted?: string;
      connection_type?: string;
      vpn_tunnel_ip?: string | null;
    },
  ): Promise<{ opened: number; closed: number; updated: number; mikrotik_active: number }> {
    const key = `${slug}:${nas.id}`;
    const inflight = this.nasReconcileInflight.get(key);
    if (inflight) return inflight;
    const run = this.reconcileNasSessionsNow(slug, nas).finally(() => {
      if (this.nasReconcileInflight.get(key) === run) this.nasReconcileInflight.delete(key);
    });
    this.nasReconcileInflight.set(key, run);
    return run;
  }

  /**
   * Atualiza pppoe_sessions do Mikrotik antes da consulta por online/offline.
   * Sem nas e sem POP, percorre os NAS Mikrotik ativos do provedor.
   * Falha de um roteador nao cancela a consulta: ela segue com o que ja esta no banco.
   */
  async refreshMikrotikPresence(
    slug: string,
    scope?: { nasId?: number; popId?: number },
  ): Promise<void> {
    const s = this.schema(slug);
    const where = ['nas.is_active = 1', "nas.type = 'mikrotik_api'"];
    const params: number[] = [];
    if (scope?.nasId) {
      where.push('nas.id = ?');
      params.push(scope.nasId);
    } else if (scope?.popId) {
      where.push(nasLinkedToPopSql(s, 'nas'));
      params.push(scope.popId, scope.popId);
    }
    const nasList = await this.dataSource.query(
      `SELECT nas.id, nas.name, nas.host, nas.port, nas.username, nas.password_encrypted,
              nas.connection_type, nas.vpn_tunnel_ip
       FROM \`${s}\`.\`nas\` nas
       WHERE ${where.join(' AND ')}`,
      params,
    );
    for (const nas of nasList) {
      try {
        await this.reconcileNasSessions(slug, nas);
      } catch (err: any) {
        this.logger.error(
          `${slug} NAS ${nas.name} (${nas.id}): consulta nao atualizou sessoes — ${err?.message || err}`,
        );
      }
    }
  }

  private async reconcileNasSessionsNow(
    slug: string,
    nas: {
      id: number | string;
      name?: string;
      host: string;
      port?: number;
      username: string;
      password_encrypted?: string;
      connection_type?: string;
      vpn_tunnel_ip?: string | null;
    },
  ): Promise<{ opened: number; closed: number; updated: number; mikrotik_active: number }> {
    const stats = { opened: 0, closed: 0, updated: 0, mikrotik_active: 0 };

    if (!nas.password_encrypted) {
      return stats;
    }

    const creds = this.nasCredentials(nas);
    const vpnOpts = mikrotikVpnOptionsFromNas(nas);

    const listed = await this.mikrotikService.listActivePppoeSessions(
      creds.host,
      creds.port,
      creds.user,
      creds.password,
      vpnOpts,
      { presenceOnly: true },
    );
    const mikrotikSessions = listed.sessions;
    const missing =
      listed.activeCount == null ? 0 : listed.activeCount - mikrotikSessions.length;
    const tolerated = Math.max(5, Math.round((listed.activeCount || 0) * 0.02));
    const listComplete = missing <= tolerated;
    stats.mikrotik_active = listed.activeCount ?? mikrotikSessions.length;
    if (!listComplete) {
      this.logger.error(
        `${slug} NAS ${nas.name || nas.id}: /ppp/active incompleto (lidos=${mikrotikSessions.length} total=${listed.activeCount}) — sessoes abertas no banco nao serao encerradas`,
      );
    }

    const mikrotikByLogin = new Map<string, (typeof mikrotikSessions)[number]>();
    for (const session of mikrotikSessions) {
      const login = session.pppoeLogin.trim().toLowerCase();
      if (!login) continue;
      mikrotikByLogin.set(login, session);
    }

    const s = this.schema(slug);
    const contracts = await this.dataSource.query(
      `SELECT id, pppoe_username
       FROM \`${s}\`.\`contracts\`
       WHERE nas_id = ?
         AND status IN ('active', 'suspended')
         AND pppoe_username IS NOT NULL
         AND TRIM(pppoe_username) != ''`,
      [nas.id],
    );

    if (contracts.length === 0) {
      return stats;
    }

    const contractIds = contracts.map((c: { id: number }) => c.id);
    const placeholders = contractIds.map(() => '?').join(',');
    const openSessions = await this.dataSource.query(
      `SELECT id, contract_id, pppoe_username
       FROM \`${s}\`.\`pppoe_sessions\`
       WHERE contract_id IN (${placeholders})
         AND disconnected_at IS NULL`,
      contractIds,
    );

    const openByContractId = new Map<number, { id: number; pppoe_username: string }>();
    for (const row of openSessions) {
      openByContractId.set(Number(row.contract_id), {
        id: Number(row.id),
        pppoe_username: row.pppoe_username,
      });
    }

    for (const contract of contracts) {
      const login = String(contract.pppoe_username).trim().toLowerCase();
      const mikrotikSession = mikrotikByLogin.get(login);
      const openDb = openByContractId.get(Number(contract.id));

      if (mikrotikSession) {
        const hadOpen = !!openDb;
        await this.upsertActiveSession(
          slug,
          contract.id,
          contract.pppoe_username,
          {
            address: mikrotikSession.address,
            ipv6Address: mikrotikSession.ipv6Address,
            ipv6Prefix: mikrotikSession.ipv6Prefix,
            ipv6Pd: mikrotikSession.ipv6Pd,
            macAddress: mikrotikSession.macAddress,
            interfaceName: mikrotikSession.interfaceName,
            service: mikrotikSession.service,
            profile: mikrotikSession.profile,
            download: mikrotikSession.download,
            upload: mikrotikSession.upload,
          },
          String(nas.id),
        );
        if (hadOpen) stats.updated++;
        else stats.opened++;
      } else if (openDb && listComplete) {
        await this.closeOpenSession(
          slug,
          openDb.id,
          'Sincronizacao automatica Mikrotik — sessao encerrada no roteador',
        );
        stats.closed++;
      }
    }

    return stats;
  }

  /** Sincroniza pppoe_sessions de todos os NAS Mikrotik ativos do provedor. */
  async syncAllNasSessionsForProvider(
    slug: string,
    options?: { sessions?: boolean; authLogs?: boolean },
  ): Promise<
    Array<{
      nas_id: number;
      nas_name: string;
      ok: boolean;
      error?: string;
      stats?: { opened: number; closed: number; updated: number; mikrotik_active: number };
      auth_logs?: {
        ok: boolean;
        captured?: number;
        scanned?: number;
        error?: string;
      };
    }>
  > {
    const s = this.schema(slug);
    const nasList = await this.dataSource.query(
      `SELECT id, name, host, port, username, password_encrypted, connection_type, vpn_tunnel_ip, mikrotik_last_log_id
       FROM \`${s}\`.\`nas\`
       WHERE is_active = 1 AND type = 'mikrotik_api'`,
    );

    const results: Array<{
      nas_id: number;
      nas_name: string;
      ok: boolean;
      error?: string;
      stats?: { opened: number; closed: number; updated: number; mikrotik_active: number };
      auth_logs?: {
        ok: boolean;
        captured?: number;
        scanned?: number;
        error?: string;
      };
    }> = [];

    const doSessions = options?.sessions !== false;
    const doLogs = options?.authLogs !== false;

    for (const nas of nasList) {
      const row: (typeof results)[number] = {
        nas_id: Number(nas.id),
        nas_name: String(nas.name || ''),
        ok: !doSessions,
      };

      if (doSessions) {
        try {
          row.stats = await this.reconcileNasSessions(slug, nas);
          row.ok = true;
        } catch (err: any) {
          row.ok = false;
          row.error = err?.message || String(err);
        }
      }

      if (doLogs) {
        try {
          const auth = await this.pullMikrotikAuthLogsForNas(slug, nas);
          row.auth_logs = {
            ok: true,
            captured: auth.captured,
            scanned: auth.scanned,
          };
        } catch (err: any) {
          this.logger.error(
            `${slug} NAS ${nas.name} (${nas.id}): falha na leitura de Mikrotik logs PPP — ${err?.message || err}`,
          );
          row.auth_logs = {
            ok: false,
            error: err?.message || String(err),
          };
        }
      }

      results.push(row);
    }

    return results;
  }

  async getSessionHistory(slug: string, contractId: number | string, limit = 50) {
    const contract = await this.getContract(slug, contractId);
    const nas = await this.getNasForContractAnyType(slug, contract);

    if (nas?.type === 'radius_nas') {
      if (!contract.pppoe_username) return [];
      const rows = await this.radiusService.getRadiusSessionHistory(
        slug,
        contract.pppoe_username,
        limit,
      );
      const now = Date.now();
      return (rows || []).map((row: any) => {
        const connectedAt = row.acctstarttime ? new Date(row.acctstarttime) : null;
        const disconnectedAt = row.acctstoptime ? new Date(row.acctstoptime) : null;
        const isActive = !row.acctstoptime;
        let durationSeconds = Number(row.acctsessiontime || 0);
        if (isActive && connectedAt) {
          durationSeconds = Math.max(
            0,
            Math.floor((now - connectedAt.getTime()) / 1000),
          );
        } else if (!durationSeconds && connectedAt && disconnectedAt) {
          durationSeconds = Math.max(
            0,
            Math.floor((disconnectedAt.getTime() - connectedAt.getTime()) / 1000),
          );
        }
        // Output = download (bytes_in UI); Input = upload (bytes_out UI)
        const bytesIn = Number(row.acctoutputoctets || 0);
        const bytesOut = Number(row.acctinputoctets || 0);
        return {
          id: row.radacctid,
          ip_address: row.framedipaddress || null,
          ipv6_prefix: row.framedipv6prefix || null,
          ipv6_pd: row.delegatedipv6prefix || null,
          interface: row.callingstationid || null,
          service: null,
          profile: null,
          connected_at: row.acctstarttime || null,
          disconnected_at: row.acctstoptime || null,
          duration_seconds: durationSeconds || null,
          bytes_in: bytesIn,
          bytes_out: bytesOut,
          disconnect_reason: row.acctterminatecause || null,
          is_active: isActive,
          duration_formatted: isActive
            ? 'Ativa'
            : this.formatDuration(durationSeconds),
          disconnect_display: disconnectedAt
            ? disconnectedAt.toLocaleString('pt-BR')
            : 'Ativa',
          bytes_in_formatted: this.formatBytes(bytesIn),
          bytes_out_formatted: this.formatBytes(bytesOut),
          source: 'radacct',
          nas_name: nas.name || null,
          nas_type: 'radius_nas',
        };
      });
    }

    const sessions = await this.dataSource.query(
      `SELECT id, ip_address, ipv6_prefix, ipv6_pd, interface, service, profile, connected_at, disconnected_at,
              duration_seconds, bytes_in, bytes_out, disconnect_reason
       FROM \`${this.schema(slug)}\`.\`pppoe_sessions\`
       WHERE contract_id = ?
       ORDER BY connected_at DESC
       LIMIT ?`,
      [contractId, limit],
    );

    return sessions.map((s: any) => ({
      ...s,
      is_active: !s.disconnected_at,
      duration_formatted: s.disconnected_at ? this.formatDuration(s.duration_seconds) : 'Ativa',
      disconnect_display: s.disconnected_at
        ? new Date(s.disconnected_at).toLocaleString('pt-BR')
        : 'Ativa',
      bytes_in_formatted: this.formatBytes(s.bytes_in),
      bytes_out_formatted: this.formatBytes(s.bytes_out),
    }));
  }

  /**
   * Extrato de trafego do cliente (sessoes PPPoE no periodo).
   * Dados em pppoe_sessions — bytes preenchidos via API Mikrotik quando disponiveis.
   */
  async getTrafficStatement(
    slug: string,
    clientId: number | string,
    filters: {
      contractId?: number | string;
      dateFrom: string;
      dateTo: string;
      starttimeOnly?: boolean;
      showOffline?: boolean;
    },
  ) {
    const s = this.schema(slug);
    const [client] = await this.dataSource.query(
      `SELECT id, name FROM \`${s}\`.\`clients\` WHERE id = ? LIMIT 1`,
      [clientId],
    );
    if (!client) throw new NotFoundException('Cliente nao encontrado');

    const dateFrom = this.parseStatementDate(filters.dateFrom, false);
    const dateTo = this.parseStatementDate(filters.dateTo, true);
    if (!dateFrom || !dateTo) {
      throw new BadRequestException('Informe data inicial e data final validas');
    }
    if (dateFrom.getTime() > dateTo.getTime()) {
      throw new BadRequestException('Data inicial nao pode ser maior que a data final');
    }

    const contracts = await this.dataSource.query(
      `
      SELECT ct.id, ct.pppoe_username, ct.status, ct.mac_address, ct.ip_address, sp.name AS plan_name
      FROM \`${s}\`.\`contracts\` ct
      LEFT JOIN \`${s}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
      WHERE ct.client_id = ?
      ORDER BY ct.id ASC
    `,
      [clientId],
    );

    if (!contracts.length) {
      return {
        client: { id: client.id, name: client.name },
        contracts: [],
        filters: {
          contract_id: null,
          date_from: this.toSqlDateTime(dateFrom),
          date_to: this.toSqlDateTime(dateTo),
          starttime_only: !!filters.starttimeOnly,
          show_offline: !!filters.showOffline,
        },
        totals: {
          connected_seconds: 0,
          disconnected_seconds: 0,
          connected_formatted: this.formatDurationLong(0),
          disconnected_formatted: this.formatDurationLong(0),
          bytes_in: 0,
          bytes_out: 0,
          bytes_total: 0,
          bytes_in_formatted: '0 B',
          bytes_out_formatted: '0 B',
          bytes_total_formatted: '0 B',
        },
        sessions: [],
      };
    }

    let contractId = filters.contractId != null && filters.contractId !== ''
      ? Number(filters.contractId)
      : Number(contracts[0].id);
    if (!contracts.some((c: any) => Number(c.id) === contractId)) {
      throw new BadRequestException('Contrato nao pertence a este cliente');
    }

    const starttimeOnly = filters.starttimeOnly !== false;
    const showOffline = !!filters.showOffline;
    const params: any[] = [contractId, this.toSqlDateTime(dateFrom), this.toSqlDateTime(dateTo)];

    let dateSql: string;
    if (starttimeOnly) {
      dateSql = 'ps.connected_at >= ? AND ps.connected_at <= ?';
    } else {
      dateSql = `ps.connected_at <= ? AND (ps.disconnected_at IS NULL OR ps.disconnected_at >= ?)`;
      // order: dateTo, dateFrom for overlap
      params[1] = this.toSqlDateTime(dateTo);
      params[2] = this.toSqlDateTime(dateFrom);
    }

    const offlineSql = showOffline ? '' : ' AND ps.disconnected_at IS NULL';

    const rows = await this.dataSource.query(
      `
      SELECT
        ps.id,
        ps.contract_id,
        ps.pppoe_username,
        ps.ip_address,
        ps.ipv6_prefix,
        ps.ipv6_pd,
        ps.interface,
        ps.interface_name,
        ps.connected_at,
        ps.disconnected_at,
        ps.duration_seconds,
        ps.bytes_in,
        ps.bytes_out,
        ps.disconnect_reason,
        ps.profile
      FROM \`${s}\`.\`pppoe_sessions\` ps
      WHERE ps.contract_id = ?
        AND ${dateSql}
        ${offlineSql}
      ORDER BY ps.connected_at DESC
      LIMIT 2000
    `,
      params,
    );

    const selectedContract = contracts.find((c: any) => Number(c.id) === contractId);
    const contractMac = normalizeMacAddress(selectedContract?.mac_address) || null;

    const now = Date.now();
    let connectedSeconds = 0;
    let bytesIn = 0;
    let bytesOut = 0;

    const sessions = rows.map((row: any) => {
      const connectedAt = new Date(row.connected_at);
      const disconnectedAt = row.disconnected_at ? new Date(row.disconnected_at) : null;
      let durationSec = Number(row.duration_seconds || 0);
      if (!disconnectedAt) {
        durationSec = Math.max(0, Math.floor((now - connectedAt.getTime()) / 1000));
      } else if (!durationSec) {
        durationSec = Math.max(
          0,
          Math.floor((disconnectedAt.getTime() - connectedAt.getTime()) / 1000),
        );
      }
      const bIn = Number(row.bytes_in || 0);
      const bOut = Number(row.bytes_out || 0);
      connectedSeconds += durationSec;
      bytesIn += bIn;
      bytesOut += bOut;

      const mac =
        normalizeMacAddress(row.interface) ||
        normalizeMacAddress(row.interface_name) ||
        contractMac;

      return {
        id: row.id,
        date: connectedAt.toLocaleDateString('pt-BR'),
        ip_address: row.ip_address || null,
        ipv6_prefix: row.ipv6_prefix || null,
        ipv6_pd: row.ipv6_pd || null,
        mac_address: mac,
        connected_at: row.connected_at,
        disconnected_at: row.disconnected_at,
        connected_display: connectedAt.toLocaleString('pt-BR'),
        disconnected_display: disconnectedAt
          ? disconnectedAt.toLocaleString('pt-BR')
          : '',
        duration_seconds: durationSec,
        duration_formatted: this.formatDurationLong(durationSec),
        bytes_in: bIn,
        bytes_out: bOut,
        bytes_total: bIn + bOut,
        bytes_in_formatted: this.formatBytes(bIn),
        bytes_out_formatted: this.formatBytes(bOut),
        bytes_total_formatted: this.formatBytes(bIn + bOut),
        is_active: !disconnectedAt,
        profile: row.profile || null,
        pppoe_username: row.pppoe_username || null,
      };
    });

    const periodSeconds = Math.max(
      0,
      Math.floor((dateTo.getTime() - dateFrom.getTime()) / 1000),
    );
    const disconnectedSeconds = Math.max(0, periodSeconds - connectedSeconds);

    return {
      client: { id: client.id, name: client.name },
      contracts: contracts.map((c: any) => ({
        id: c.id,
        label: `Contrato: ${c.id}, Login: ${c.pppoe_username || '—'}, MAC: ${c.mac_address || ''}, IP: ${c.ip_address || ''}`,
        plan_name: c.plan_name || null,
        status: c.status,
        pppoe_username: c.pppoe_username || null,
      })),
      filters: {
        contract_id: contractId,
        date_from: this.toSqlDateTime(dateFrom),
        date_to: this.toSqlDateTime(dateTo),
        starttime_only: starttimeOnly,
        show_offline: showOffline,
      },
      totals: {
        connected_seconds: connectedSeconds,
        disconnected_seconds: disconnectedSeconds,
        connected_formatted: this.formatDurationLong(connectedSeconds),
        disconnected_formatted: this.formatDurationLong(disconnectedSeconds),
        bytes_in: bytesIn,
        bytes_out: bytesOut,
        bytes_total: bytesIn + bytesOut,
        bytes_in_formatted: this.formatBytes(bytesIn),
        bytes_out_formatted: this.formatBytes(bytesOut),
        bytes_total_formatted: this.formatBytes(bytesIn + bytesOut),
      },
      sessions,
    };
  }

  private parseStatementDate(value: string, endOfDayFallback: boolean): Date | null {
    if (!value?.trim()) return null;
    const raw = value.trim();
    // YYYY-MM-DD or YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm:ss
    const iso = raw.includes('T') ? raw : raw.replace(' ', 'T');
    let d = new Date(iso);
    if (Number.isNaN(d.getTime()) && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      d = new Date(endOfDayFallback ? `${raw}T23:59:59` : `${raw}T00:00:00`);
    }
    // DD/MM/YYYY[ HH:mm:ss]
    if (Number.isNaN(d.getTime())) {
      const m = raw.match(
        /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/,
      );
      if (m) {
        const [, dd, mm, yyyy, hh, mi, ss] = m;
        d = new Date(
          Number(yyyy),
          Number(mm) - 1,
          Number(dd),
          hh != null ? Number(hh) : endOfDayFallback ? 23 : 0,
          mi != null ? Number(mi) : endOfDayFallback ? 59 : 0,
          ss != null ? Number(ss) : endOfDayFallback ? 59 : 0,
        );
      }
    }
    return Number.isNaN(d.getTime()) ? null : d;
  }

  private toSqlDateTime(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${y}-${m}-${day} ${hh}:${mi}:${ss}`;
  }

  private formatDurationLong(seconds: number | null): string {
    const total = Math.max(0, Number(seconds || 0));
    const days = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (days > 0) return `${days} days, ${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private parseMikrotikTime(timeStr: string): Date | null {
    if (!timeStr) return null;
    try {
      const normalized = timeStr.replace(/\/(\d{4})/, ' $1').replace(/\//g, '-');
      const d = new Date(normalized);
      return Number.isNaN(d.getTime()) ? null : d;
    } catch {
      return null;
    }
  }

  private extractDisconnectReason(message: string): string {
    const lower = message.toLowerCase();
    if (lower.includes('user request')) return 'Solicitação do usuário';
    if (lower.includes('session timeout')) return 'Timeout de sessão';
    if (lower.includes('link failure')) return 'Falha no link';
    if (lower.includes('auth')) return 'Erro de autenticação';
    if (lower.includes('idle')) return 'Ocioso (idle)';
    return message.substring(0, 100);
  }

  private formatDuration(seconds: number | null): string {
    if (!seconds) return '-';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  }

  private formatBytes(bytes: number | null): string {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = Number(bytes);
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    return `${value.toFixed(1)} ${units[unit]}`;
  }
}
