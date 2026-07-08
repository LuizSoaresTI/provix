import '../nas/mikrotik-routeros-patch';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';
import { RouterOSAPI } from 'node-routeros';
import { MikrotikService, mikrotikVpnOptionsFromNas } from '../nas/mikrotik.service';

@Injectable()
export class PppoeService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private mikrotikService: MikrotikService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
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
      `SELECT id, pppoe_username, pppoe_password, status, nas_id, pop_id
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
         WHERE n.pop_id = ? AND n.is_active = 1 AND n.type = 'mikrotik_api'
         LIMIT 1`,
        [contract.pop_id],
      );
      if (nas) return nas;
    }

    const [fallback] = await this.dataSource.query(
      `SELECT * FROM \`${s}\`.\`nas\` WHERE is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
    );
    return fallback || null;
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
    const contract = await this.getContract(slug, contractId);

    if (!contract.pppoe_username) {
      return {
        online: false,
        username: null,
        contract_status: contract.status,
        message: 'Contrato sem login PPPoE configurado',
      };
    }

    const nas = await this.getNasForContract(slug, contract);
    if (!nas?.password_encrypted) {
      return {
        online: false,
        username: contract.pppoe_username,
        contract_status: contract.status,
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

    if (!session.online) {
      const base = {
        online: false as const,
        username: contract.pppoe_username,
        contract_status: contract.status,
        nas_name: nas.name,
      };
      if (contract.status === 'suspended') {
        const last = await this.getLastOpenSession(slug, contractId);
        if (last) {
          return {
            ...base,
            profile: last.profile || 'suspenso',
            ip_address: last.ip_address,
            ipv6_address: last.ipv6_address,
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
      session_id: activeSession.sessionId || null,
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
      ipv6Address?: string;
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

    if (!existing) {
      await this.dataSource.query(
        `INSERT INTO \`${s}\`.\`pppoe_sessions\`
          (contract_id, pppoe_username, nas_id, ip_address, interface, interface_name, service, profile,
           connected_at, bytes_in, bytes_out)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?)`,
        [
          contractId,
          username,
          nasId,
          session.address || null,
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
         SET bytes_in = ?, bytes_out = ?, ip_address = ?, interface = COALESCE(?, interface),
             interface_name = COALESCE(?, interface_name),
             service = COALESCE(?, service), profile = COALESCE(?, profile)
         WHERE id = ?`,
        [
          bytesIn,
          bytesOut,
          session.address || null,
          session.macAddress || null,
          session.interfaceName || null,
          session.service || null,
          session.profile || null,
          existing.id,
        ],
      );
    }
  }

  async syncLogs(slug: string, contractId: number | string) {
    const contract = await this.getContract(slug, contractId);
    if (!contract.pppoe_username) {
      return { synced: 0, message: 'Sem login PPPoE' };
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

  async recordReactivationSession(slug: string, contractId: number | string) {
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
        disconnect_reason = 'Reativação manual'
       WHERE id = ?`,
      [durationSeconds, blockSession.id],
    );
  }

  private async getLastOpenSession(slug: string, contractId: number | string) {
    const [row] = await this.dataSource.query(
      `SELECT ip_address, interface, interface_name, service, profile FROM \`${this.schema(slug)}\`.\`pppoe_sessions\`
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
    const stats = { opened: 0, closed: 0, updated: 0, mikrotik_active: 0 };

    if (!nas.password_encrypted) {
      return stats;
    }

    const creds = this.nasCredentials(nas);
    const vpnOpts = mikrotikVpnOptionsFromNas(nas);
    const mikrotikSessions = await this.mikrotikService.listActivePppoeSessions(
      creds.host,
      creds.port,
      creds.user,
      creds.password,
      vpnOpts,
    );
    stats.mikrotik_active = mikrotikSessions.length;

    const mikrotikByLogin = new Map<string, (typeof mikrotikSessions)[number]>();
    for (const session of mikrotikSessions) {
      mikrotikByLogin.set(session.pppoeLogin.toLowerCase(), session);
    }

    const s = this.schema(slug);
    const contracts = await this.dataSource.query(
      `SELECT id, pppoe_username
       FROM \`${s}\`.\`contracts\`
       WHERE nas_id = ?
         AND status = 'active'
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
      } else if (openDb) {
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
  async syncAllNasSessionsForProvider(slug: string): Promise<
    Array<{
      nas_id: number;
      nas_name: string;
      ok: boolean;
      error?: string;
      stats?: { opened: number; closed: number; updated: number; mikrotik_active: number };
    }>
  > {
    const s = this.schema(slug);
    const nasList = await this.dataSource.query(
      `SELECT id, name, host, port, username, password_encrypted, connection_type, vpn_tunnel_ip
       FROM \`${s}\`.\`nas\`
       WHERE is_active = 1 AND type = 'mikrotik_api'`,
    );

    const results: Array<{
      nas_id: number;
      nas_name: string;
      ok: boolean;
      error?: string;
      stats?: { opened: number; closed: number; updated: number; mikrotik_active: number };
    }> = [];

    for (const nas of nasList) {
      try {
        const stats = await this.reconcileNasSessions(slug, nas);
        results.push({
          nas_id: Number(nas.id),
          nas_name: String(nas.name || ''),
          ok: true,
          stats,
        });
      } catch (err: any) {
        results.push({
          nas_id: Number(nas.id),
          nas_name: String(nas.name || ''),
          ok: false,
          error: err?.message || String(err),
        });
      }
    }

    return results;
  }

  async getSessionHistory(slug: string, contractId: number | string, limit = 50) {
    await this.getContract(slug, contractId);
    const sessions = await this.dataSource.query(
      `SELECT id, ip_address, interface, service, profile, connected_at, disconnected_at,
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
