import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as crypto from 'crypto';
import { CreateNasDto } from './dto/create-nas.dto';
import { UpdateNasDto } from './dto/update-nas.dto';
import { MikrotikService, MIKROTIK_SUSPENDED_PROFILE, mikrotikVpnOptionsFromNas } from './mikrotik.service';
import { RadiusService } from '../radius/radius.service';
import {
  isAssignableFixedHostIp,
  isIpInRange,
  isValidIpv4,
  listAssignableIpsInRange,
  listAvailableIpsInRange,
} from './fixed-ip-pool.util';
import { servicePlanAvailableForAnyPopsSql } from '../service-plans/service-plan-pop.util';
import { nasLinkedToPopSql, normalizeNasPopIds } from './nas-pop.util';

const execFileAsync = promisify(execFile);

/** Mesma convencao de allocateRadiusPortBlock em ProvidersService. */
const RADIUS_DOCKER_COA_OFFSET = 1987;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const PROVIDER_SLUG_RE = /^[a-z0-9-]+$/;

@Injectable()
export class NasService {
  private readonly logger = new Logger(NasService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private mikrotikService: MikrotikService,
    private radiusService: RadiusService,
  ) {}

  private encryptPassword(password: string): string {
    const key = crypto.scryptSync(process.env.JWT_SECRET || 'default', 'provix-nas', 32);
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    const encrypted = Buffer.concat([cipher.update(password), cipher.final()]);
    return iv.toString('hex') + ':' + encrypted.toString('hex');
  }

  private decryptPassword(encrypted: string): string {
    const [ivHex, encryptedHex] = encrypted.split(':');
    const key = crypto.scryptSync(process.env.JWT_SECRET || 'default', 'provix-nas', 32);
    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([decipher.update(Buffer.from(encryptedHex, 'hex')), decipher.final()]).toString();
  }

  /**
   * Espelha NAS radius_nas em provix_radius.nas (read_clients do FreeRADIUS).
   * shortname estavel: {slug}-nas-{id}. Reaproveita decryptPassword (mesmo do CoA).
   */
  private async syncRadiusClientTable(
    providerSlug: string,
    nas: { id: number; name: string; host: string; radius_secret: string | null },
    action: 'upsert' | 'delete',
  ): Promise<void> {
    const nasname = String(nas.host || '').trim();
    const shortname = `${providerSlug}-nas-${nas.id}`;

    if (action === 'delete') {
      await this.dataSource.query(
        `DELETE FROM \`provix_radius\`.\`nas\`
         WHERE shortname = ?
            OR (provider_slug = ? AND nasname = ?)`,
        [shortname, providerSlug, nasname],
      );
      this.logger.log(
        `provix_radius.nas: removido client shortname=${shortname} nasname=${nasname}`,
      );
      return;
    }

    if (!nasname) {
      this.logger.warn(
        `syncRadiusClientTable: host vazio para NAS id=${nas.id} slug=${providerSlug}`,
      );
      return;
    }
    if (!nas.radius_secret) {
      this.logger.warn(
        `syncRadiusClientTable: radius_secret ausente para NAS id=${nas.id} — client FreeRADIUS nao sincronizado`,
      );
      return;
    }

    let secret: string;
    try {
      secret = this.decryptPassword(nas.radius_secret);
    } catch {
      secret = String(nas.radius_secret);
    }

    const [byShort] = await this.dataSource.query(
      `SELECT id FROM \`provix_radius\`.\`nas\` WHERE shortname = ? LIMIT 1`,
      [shortname],
    );
    const [byHost] = !byShort
      ? await this.dataSource.query(
          `SELECT id FROM \`provix_radius\`.\`nas\`
           WHERE nasname = ? AND (provider_slug = ? OR provider_slug IS NULL)
           LIMIT 1`,
          [nasname, providerSlug],
        )
      : [null];

    const existingId = byShort?.id ?? byHost?.id;
    if (existingId) {
      await this.dataSource.query(
        `UPDATE \`provix_radius\`.\`nas\`
         SET nasname = ?, shortname = ?, secret = ?, provider_slug = ?, type = 'other'
         WHERE id = ?`,
        [nasname, shortname, secret, providerSlug, existingId],
      );
      this.logger.log(
        `provix_radius.nas: atualizado id=${existingId} shortname=${shortname} nasname=${nasname}`,
      );
    } else {
      await this.dataSource.query(
        `INSERT INTO \`provix_radius\`.\`nas\`
           (nasname, shortname, type, secret, provider_slug)
         VALUES (?, ?, 'other', ?, ?)`,
        [nasname, shortname, secret, providerSlug],
      );
      this.logger.log(
        `provix_radius.nas: inserido shortname=${shortname} nasname=${nasname}`,
      );
    }
  }

  private parseIpv4(raw: unknown): string | null {
    const value = String(raw || '').trim();
    const match = value.match(IPV4_RE);
    if (!match) return null;
    const octets = match.slice(1).map(Number);
    if (octets.some((n) => n < 0 || n > 255)) return null;
    return octets.join('.');
  }

  private collectNasSourceIps(nas: {
    host?: string | null;
    radius_incoming_host?: string | null;
  }): string[] {
    const ips = new Set<string>();
    for (const raw of [nas.host, nas.radius_incoming_host]) {
      const ip = this.parseIpv4(raw);
      if (ip) ips.add(ip);
    }
    return [...ips];
  }

  /**
   * Porta CoA publicada no Docker (host), nao a porta 3799 do NAS.
   * Convenção: auth + 1987 (1812→3799, 11812→13799).
   */
  private dockerPublishedCoaPort(authPort: number): number {
    return authPort + RADIUS_DOCKER_COA_OFFSET;
  }

  /**
   * UFW (portas publicadas no host) + DOCKER-USER (IP interno 1812/1813/3799).
   * Falha nao propaga — so loga. Chamado apos syncRadiusClientTable.
   */
  private async ensureFirewallRulesForNas(
    providerSlug: string,
    nas: { id?: number | string; host?: string | null; radius_incoming_host?: string | null },
  ): Promise<void> {
    try {
      if (!PROVIDER_SLUG_RE.test(providerSlug)) {
        this.logger.error(
          `ensureFirewallRulesForNas: slug invalido=${providerSlug} — firewall nao aplicado`,
        );
        return;
      }

      const sourceIps = this.collectNasSourceIps(nas);
      if (!sourceIps.length) {
        this.logger.error(
          `ensureFirewallRulesForNas: NAS id=${nas.id} slug=${providerSlug} sem IPv4 em host/radius_incoming_host — firewall nao aplicado`,
        );
        return;
      }

      const [ports] = await this.dataSource.query(
        `SELECT radius_auth_port, radius_acct_port
         FROM \`provix_core\`.\`providers\` WHERE slug = ? LIMIT 1`,
        [providerSlug],
      );
      const authPort = Number(ports?.radius_auth_port);
      const acctPort = Number(ports?.radius_acct_port) || authPort + 1;
      if (!Number.isInteger(authPort) || authPort < 1 || authPort > 65535) {
        this.logger.error(
          `ensureFirewallRulesForNas: slug=${providerSlug} sem radius_auth_port valido — firewall nao aplicado`,
        );
        return;
      }
      const coaHostPort = this.dockerPublishedCoaPort(authPort);
      const containerName = `freeradius-${providerSlug}`;

      for (const srcIp of sourceIps) {
        const { stdout, stderr } = await execFileAsync(
          'ssh',
          [
            'freeradius-docker',
            '/usr/local/sbin/provix-ensure-radius-fw.sh',
            containerName,
            srcIp,
            String(authPort),
            String(acctPort),
            String(coaHostPort),
          ],
          { timeout: 60000 },
        );
        const detail = [stdout, stderr].filter(Boolean).map((s) => String(s).trim()).join('\n');
        this.logger.log(
          `Firewall RADIUS OK slug=${providerSlug} nasId=${nas.id} src=${srcIp} ` +
            `container=${containerName} ufw=${authPort}/${acctPort}/${coaHostPort}` +
            (detail ? `\n${detail}` : ''),
        );
      }
    } catch (e: any) {
      const detail = [e.stderr, e.stdout, e.message]
        .filter(Boolean)
        .map((s) => String(s).trim())
        .join('\n');
      this.logger.error(
        `Falha ao aplicar firewall RADIUS slug=${providerSlug} nasId=${nas.id} ` +
          `host=${nas.host}: ${detail || e.message}`,
      );
    }
  }

  async findAll(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    const rows = await this.dataSource.query(`SELECT n.*, p.name as pop_name FROM \`${schema}\`.\`nas\` n LEFT JOIN \`${schema}\`.\`pops\` p ON n.pop_id = p.id ORDER BY n.name ASC`);
    return this.attachPopLinks(schema, rows);
  }

  async findByPop(providerSlug: string, popId: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(
      `SELECT n.id, n.name, n.type, n.host, n.is_active
       FROM \`${schema}\`.\`nas\` n
       WHERE n.is_active = 1 AND ${nasLinkedToPopSql(schema, 'n')}
       ORDER BY n.name ASC`,
      [popId, popId],
    );
  }

  async findOne(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [nas] = await this.dataSource.query(`SELECT n.*, p.name as pop_name FROM \`${schema}\`.\`nas\` n LEFT JOIN \`${schema}\`.\`pops\` p ON n.pop_id = p.id WHERE n.id = ?`, [id]);
    if (!nas) throw new NotFoundException('NAS não encontrado');
    const [withLinks] = await this.attachPopLinks(schema, [nas]);
    return withLinks;
  }

  async create(providerSlug: string, dto: CreateNasDto) {
    const schema = `provix_isp_${providerSlug}`;
    const encPass = dto.password ? this.encryptPassword(dto.password) : null;
    const encRadius = dto.radiusSecret ? this.encryptPassword(dto.radiusSecret) : null;

    const popIds = dto.popIds !== undefined ? normalizeNasPopIds(dto.popIds) : normalizeNasPopIds(dto.popId);
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`nas\` (pop_id, name, type, host, radius_incoming_host, radius_mac_check, port, username, password_encrypted, radius_secret, radius_port, blocking_profile, blocking_pool, radius_bloqueio_cidr, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        popIds[0] ?? null,
        dto.name,
        dto.type,
        dto.host,
        dto.radiusIncomingHost?.trim() || null,
        dto.radiusMacCheck ? 1 : 0,
        dto.port || 8728,
        dto.username || null,
        encPass,
        encRadius,
        dto.radiusPort || 1812,
        dto.blockingProfile || 'bloqueio',
        dto.blockingPool || '10.24.0.0/22',
        dto.radiusBloqueioCidr?.trim() || dto.blockingPool || '10.24.0.0/22',
        dto.notes || null,
      ],
    );
    const id = result.insertId;
    await this.syncPopLinks(schema, id, popIds);

    // Se Mikrotik API, testar e configurar
    if (dto.type === 'mikrotik_api' && dto.username && dto.password) {
      try {
        const testResult = await this.mikrotikService.testConnection(dto.host, dto.port || 8728, dto.username, dto.password);
        const status = testResult.success ? 'online' : 'error';
        await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET last_check_at = NOW(), last_check_status = ? WHERE id = ?`, [status, id]);

        if (testResult.success) {
          await this.mikrotikService.ensureSuspensionSetup(dto.host, dto.port || 8728, dto.username, dto.password);
          const plans = await this.queryActivePlansForMikrotik(schema, popIds);
          if (plans.length > 0) await this.mikrotikService.syncPlans(dto.host, dto.port || 8728, dto.username, dto.password, plans);
          await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET last_sync_at = NOW() WHERE id = ?`, [id]);
        }
      } catch (e) {
        await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET last_check_status = 'error' WHERE id = ?`, [id]);
      }
    }

    if (dto.type === 'radius_nas') {
      try {
        const created = await this.findOne(providerSlug, id);
        await this.syncRadiusClientTable(
          providerSlug,
          {
            id: Number(created.id),
            name: created.name,
            host: created.host,
            radius_secret: created.radius_secret,
          },
          'upsert',
        );
        await this.ensureFirewallRulesForNas(providerSlug, created);
      } catch (e: any) {
        this.logger.error(
          `Falha ao sincronizar provix_radius.nas apos create NAS id=${id}: ${e?.message || e}`,
        );
      }
    }

    return this.findOne(providerSlug, id);
  }

  async update(providerSlug: string, id: string, dto: UpdateNasDto) {
    const schema = `provix_isp_${providerSlug}`;
    const before = await this.findOne(providerSlug, id);
    const fields: string[] = [];
    const values: any[] = [];
    const popIds =
      dto.popIds !== undefined
        ? normalizeNasPopIds(dto.popIds)
        : dto.popId !== undefined
          ? normalizeNasPopIds(dto.popId)
          : undefined;
    if (popIds !== undefined) { fields.push('pop_id = ?'); values.push(popIds[0] ?? null); }
    if (dto.name) { fields.push('name = ?'); values.push(dto.name); }
    if (dto.type) { fields.push('type = ?'); values.push(dto.type); }
    if (dto.host) { fields.push('host = ?'); values.push(dto.host); }
    if (dto.radiusIncomingHost !== undefined) {
      fields.push('radius_incoming_host = ?');
      values.push(dto.radiusIncomingHost?.trim() || null);
    }
    if (dto.radiusMacCheck !== undefined) {
      fields.push('radius_mac_check = ?');
      values.push(dto.radiusMacCheck ? 1 : 0);
    }
    if (dto.port !== undefined) { fields.push('port = ?'); values.push(dto.port); }
    if (dto.username !== undefined) { fields.push('username = ?'); values.push(dto.username); }
    if (dto.password) { fields.push('password_encrypted = ?'); values.push(this.encryptPassword(dto.password)); }
    if (dto.radiusSecret) { fields.push('radius_secret = ?'); values.push(this.encryptPassword(dto.radiusSecret)); }
    if (dto.radiusPort !== undefined) { fields.push('radius_port = ?'); values.push(dto.radiusPort); }
    if (dto.blockingProfile) { fields.push('blocking_profile = ?'); values.push(dto.blockingProfile); }
    if (dto.blockingPool) { fields.push('blocking_pool = ?'); values.push(dto.blockingPool); }
    if (dto.radiusBloqueioCidr !== undefined) {
      fields.push('radius_bloqueio_cidr = ?');
      values.push(dto.radiusBloqueioCidr?.trim() || '10.24.0.0/22');
    }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }
    if (dto.connectionType !== undefined) { fields.push('connection_type = ?'); values.push(dto.connectionType); }
    if (dto.vpnTunnelIp !== undefined) { fields.push('vpn_tunnel_ip = ?'); values.push(dto.vpnTunnelIp); }
    if (dto.fixedIpRangeStart !== undefined) { fields.push('fixed_ip_range_start = ?'); values.push(dto.fixedIpRangeStart || null); }
    if (dto.fixedIpRangeEnd !== undefined) { fields.push('fixed_ip_range_end = ?'); values.push(dto.fixedIpRangeEnd || null); }
    if (fields.length > 0) { values.push(id); await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET ${fields.join(', ')} WHERE id = ?`, values); }
    if (popIds !== undefined) {
      await this.syncPopLinks(schema, Number(id), popIds);
    }

    const after = await this.findOne(providerSlug, id);
    try {
      if (after.type === 'radius_nas') {
        await this.syncRadiusClientTable(
          providerSlug,
          {
            id: Number(after.id),
            name: after.name,
            host: after.host,
            radius_secret: after.radius_secret,
          },
          'upsert',
        );
        await this.ensureFirewallRulesForNas(providerSlug, after);
      } else if (before.type === 'radius_nas') {
        await this.syncRadiusClientTable(
          providerSlug,
          {
            id: Number(before.id),
            name: before.name,
            host: before.host,
            radius_secret: before.radius_secret,
          },
          'delete',
        );
      }
    } catch (e: any) {
      this.logger.error(
        `Falha ao sincronizar provix_radius.nas apos update NAS id=${id}: ${e?.message || e}`,
      );
    }

    return after;
  }

  async remove(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    const nas = await this.findOne(providerSlug, id);

    const [active] = await this.dataSource.query(
      `SELECT COUNT(*) as total FROM \`${schema}\`.\`contracts\`
       WHERE nas_id = ? AND status IN ('active', 'suspended')`,
      [id],
    );
    if (Number(active?.total || 0) > 0) {
      throw new BadRequestException(
        `Não é possível excluir: existem ${active.total} contrato(s) ativo(s)/suspenso(s) vinculados a este NAS. Reatribua os contratos antes.`,
      );
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET nas_id = NULL WHERE nas_id = ?`,
      [id],
    );
    await this.dataSource.query(`DELETE FROM \`${schema}\`.\`nas\` WHERE id = ?`, [id]);

    if (nas.type === 'radius_nas') {
      try {
        await this.syncRadiusClientTable(
          providerSlug,
          {
            id: Number(nas.id),
            name: nas.name,
            host: nas.host,
            radius_secret: nas.radius_secret,
          },
          'delete',
        );
      } catch (e: any) {
        this.logger.error(
          `Falha ao remover client provix_radius.nas apos delete NAS id=${id}: ${e?.message || e}`,
        );
      }
    }

    return { message: 'NAS excluído com sucesso' };
  }

  private async getUsedFixedIpsOnNas(
    providerSlug: string,
    nasId: number | string,
    excludeContractId?: number | string,
  ): Promise<string[]> {
    const schema = `provix_isp_${providerSlug}`;
    const params: (number | string)[] = [nasId];
    let excludeSql = '';
    if (excludeContractId != null) {
      excludeSql = ' AND id != ?';
      params.push(excludeContractId);
    }
    const rows = await this.dataSource.query(
      `SELECT ip_address FROM \`${schema}\`.\`contracts\`
       WHERE nas_id = ?
         AND status IN ('active', 'suspended')
         AND ip_address IS NOT NULL
         AND TRIM(ip_address) != ''
         ${excludeSql}`,
      params,
    );
    return rows.map((r: { ip_address: string }) => r.ip_address.trim());
  }

  private assertNasFixedIpRangeConfigured(nas: {
    fixed_ip_range_start?: string | null;
    fixed_ip_range_end?: string | null;
  }) {
    const start = nas.fixed_ip_range_start?.trim();
    const end = nas.fixed_ip_range_end?.trim();
    if (!start || !end) {
      throw new BadRequestException('Faixa de IP fixo nao configurada para este NAS');
    }
    if (!isValidIpv4(start) || !isValidIpv4(end)) {
      throw new BadRequestException('Faixa de IP fixo do NAS invalida');
    }
    return { start, end };
  }

  async getIpPoolSummary(providerSlug: string, nasId: number | string) {
    const nas = await this.findOne(providerSlug, nasId);
    const start = nas.fixed_ip_range_start?.trim() || null;
    const end = nas.fixed_ip_range_end?.trim() || null;

    if (!start || !end) {
      return {
        fixed_ip_range_start: start,
        fixed_ip_range_end: end,
        total_in_range: 0,
        in_use: 0,
        available: 0,
      };
    }

    const used = await this.getUsedFixedIpsOnNas(providerSlug, nasId);
    const totalInRange = listAssignableIpsInRange(start, end).length;
    const availableList = listAvailableIpsInRange(start, end, used);

    return {
      fixed_ip_range_start: start,
      fixed_ip_range_end: end,
      total_in_range: totalInRange,
      in_use: used.length,
      available: availableList.length,
    };
  }

  async getAvailableIps(providerSlug: string, nasId: number | string) {
    const nas = await this.findOne(providerSlug, nasId);
    const { start, end } = this.assertNasFixedIpRangeConfigured(nas);
    const used = await this.getUsedFixedIpsOnNas(providerSlug, nasId);
    const ips = listAvailableIpsInRange(start, end, used);
    return { ips, total: ips.length };
  }

  async assertIpAvailableOnNas(
    providerSlug: string,
    nasId: number | string,
    ip: string,
    excludeContractId?: number | string,
  ) {
    const nas = await this.findOne(providerSlug, nasId);
    const { start, end } = this.assertNasFixedIpRangeConfigured(nas);
    const trimmed = ip.trim();
    if (!isValidIpv4(trimmed)) {
      throw new BadRequestException('IP invalido');
    }
    if (!isIpInRange(trimmed, start, end)) {
      throw new BadRequestException('IP fora da faixa configurada para este NAS');
    }
    if (!isAssignableFixedHostIp(trimmed)) {
      throw new BadRequestException(
        'Este IP nao pode ser atribuido (endereco de rede ou broadcast). Escolha outro IP da faixa.',
      );
    }
    const used = await this.getUsedFixedIpsOnNas(providerSlug, nasId, excludeContractId);
    if (used.includes(trimmed)) {
      throw new BadRequestException('Este IP ja esta em uso por outro contrato');
    }
    return trimmed;
  }

  async testConnection(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    const nas = await this.findOne(providerSlug, id);

    if (nas.type === 'radius_nas') {
      return this.getRadiusNasStatus(providerSlug, id, nas);
    }

    if (nas.type !== 'mikrotik_api') {
      throw new BadRequestException('Teste de conexão disponível apenas para Mikrotik API');
    }
    const password = this.decryptPassword(nas.password_encrypted);
    const result = await this.mikrotikService.testConnection(
      nas.host,
      nas.port,
      nas.username,
      password,
      mikrotikVpnOptionsFromNas(nas),
    );
    const status = result.success ? 'online' : 'error';
    await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET last_check_at = NOW(), last_check_status = ? WHERE id = ?`, [status, id]);
    return result;
  }

  /**
   * Status real radius_nas: ping + sessoes/accounting no FreeRADIUS (radacct).
   * Nao usa CoA/3799 (caminho inverso no CGNAT).
   */
  async getRadiusNasStatus(
    providerSlug: string,
    id: string,
    nasRow?: any,
  ) {
    const schema = `provix_isp_${providerSlug}`;
    const nas = nasRow || (await this.findOne(providerSlug, id));
    if (nas.type !== 'radius_nas') {
      throw new BadRequestException('Status RADIUS disponivel apenas para NAS radius_nas');
    }

    const host = String(nas.host || '').trim();
    const incoming = String(nas.radius_incoming_host || '').trim();
    const pingHosts = [incoming, host].filter(Boolean);
    const nasIpCandidates = [host, incoming].filter(Boolean);

    const contractRows = await this.dataSource.query(
      `SELECT pppoe_username FROM \`${schema}\`.\`contracts\`
       WHERE nas_id = ?
         AND pppoe_username IS NOT NULL
         AND pppoe_username <> ''
         AND status IN ('active', 'suspended')`,
      [id],
    );
    const usernames = (contractRows || [])
      .map((r: any) => String(r.pppoe_username || '').trim())
      .filter(Boolean);

    // IPs que o accounting realmente grava (podem diferir do host cadastrado no NAT)
    if (usernames.length) {
      const placeholders = usernames.map(() => '?').join(',');
      const acctIps = await this.dataSource.query(
        `SELECT DISTINCT nasipaddress FROM \`provix_radius\`.\`radacct\`
         WHERE username IN (${placeholders})
           AND provider_slug = ?
           AND nasipaddress IS NOT NULL
           AND nasipaddress <> ''
         ORDER BY radacctid DESC
         LIMIT 20`,
        [...usernames, providerSlug],
      );
      for (const row of acctIps || []) {
        const ip = String(row.nasipaddress || '').trim();
        if (ip && !nasIpCandidates.includes(ip)) nasIpCandidates.push(ip);
      }
    }

    const connectivity = await this.radiusService.checkNasViaFreeradiusSessions({
      providerSlug,
      pingHosts,
      nasIpCandidates,
      usernames,
      recentMinutes: 30,
    });

    const status = connectivity.online ? 'online' : 'offline';
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`nas\` SET last_check_at = NOW(), last_check_status = ? WHERE id = ?`,
      [status, id],
    );

    return {
      success: connectivity.online,
      message: connectivity.detail,
      identity: nas.name,
      online: connectivity.online,
      ping: connectivity.ping,
      activeSessions: connectivity.activeSessions,
      recentAccounting: connectivity.recentAccounting,
      detail: connectivity.detail,
      host: connectivity.pingHost || incoming || host,
      last_check_status: status,
      source: 'freeradius_radacct',
    };
  }

  async syncPlans(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    const nas = await this.findOne(providerSlug, id);
    if (nas.type !== 'mikrotik_api') throw new BadRequestException('Sincronização disponível apenas para Mikrotik API');
    const password = this.decryptPassword(nas.password_encrypted);
    await this.mikrotikService.ensureSuspensionSetup(
      nas.host,
      nas.port,
      nas.username,
      password,
      mikrotikVpnOptionsFromNas(nas),
    );
    const plans = await this.queryActivePlansForMikrotik(schema, nas.pop_ids || []);
    const result = await this.mikrotikService.syncPlans(
      nas.host,
      nas.port,
      nas.username,
      password,
      plans,
      mikrotikVpnOptionsFromNas(nas),
    );
    await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET last_sync_at = NOW() WHERE id = ?`, [id]);
    return result;
  }

  async syncProfiles(providerSlug: string, id: string) {
    return this.syncPlans(providerSlug, id);
  }

  async getSessions(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    const nas = await this.findOne(providerSlug, id);
    if (nas.type !== 'mikrotik_api') throw new BadRequestException('Sessões disponíveis apenas para Mikrotik API');
    const password = this.decryptPassword(nas.password_encrypted);
    return this.mikrotikService.listSecrets(
      nas.host,
      nas.port,
      nas.username,
      password,
      mikrotikVpnOptionsFromNas(nas),
    );
  }

  async toggleStatus(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    const nas = await this.findOne(providerSlug, id);
    const newStatus = nas.is_active ? 0 : 1;
    await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET is_active = ? WHERE id = ?`, [newStatus, id]);
    return this.findOne(providerSlug, id);
  }

  /** Planos ativos dos POPs do NAS; sem vinculo = todos (compatibilidade). */
  private queryActivePlansForMikrotik(schema: string, popIds: Array<number | string>) {
    const fields = `sp.name, sp.download_mbps as downloadMbps, sp.upload_mbps as uploadMbps, sp.mikrotik_profile as mikrotikProfile`;
    const ids = normalizeNasPopIds(popIds);
    if (!ids.length) {
      return this.dataSource.query(
        `SELECT ${fields} FROM \`${schema}\`.\`service_plans\` sp WHERE sp.is_active = 1`,
      );
    }
    return this.dataSource.query(
      `SELECT ${fields}
       FROM \`${schema}\`.\`service_plans\` sp
       WHERE sp.is_active = 1
         AND ${servicePlanAvailableForAnyPopsSql(schema, 'sp', ids.length)}`,
      ids,
    );
  }

  private async attachPopLinks(schema: string, rows: any[]) {
    if (!rows.length) return rows;
    const ids = rows.map((row) => Number(row.id)).filter((id) => id > 0);
    if (!ids.length) return rows;
    const placeholders = ids.map(() => '?').join(', ');
    const links = await this.dataSource.query(
      `SELECT np.nas_id, np.pop_id, p.name AS pop_name
       FROM \`${schema}\`.\`nas_pops\` np
       JOIN \`${schema}\`.\`pops\` p ON p.id = np.pop_id
       WHERE np.nas_id IN (${placeholders})
       ORDER BY p.name ASC`,
      ids,
    );
    const byNas = new Map<number, Array<{ pop_id: number; pop_name: string }>>();
    for (const link of links) {
      const nasId = Number(link.nas_id);
      const list = byNas.get(nasId) || [];
      list.push({ pop_id: Number(link.pop_id), pop_name: String(link.pop_name || '') });
      byNas.set(nasId, list);
    }
    for (const row of rows) {
      const list = byNas.get(Number(row.id)) || [];
      if (!list.length && row.pop_id) {
        row.pop_ids = [Number(row.pop_id)];
        row.pop_names = row.pop_name ? [String(row.pop_name)] : [];
      } else {
        row.pop_ids = list.map((item) => item.pop_id);
        row.pop_names = list.map((item) => item.pop_name).filter(Boolean);
        if (row.pop_names.length) {
          row.pop_name = row.pop_names.join(', ');
        }
      }
    }
    return rows;
  }

  private async syncPopLinks(schema: string, nasId: number, popIds: number[]) {
    const unique = normalizeNasPopIds(popIds);
    if (unique.length > 0) {
      const placeholders = unique.map(() => '?').join(',');
      const rows = await this.dataSource.query(
        `SELECT id FROM \`${schema}\`.\`pops\` WHERE id IN (${placeholders})`,
        unique,
      );
      if (rows.length !== unique.length) {
        throw new BadRequestException('Um ou mais POPs nao foram encontrados');
      }
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query(`DELETE FROM \`${schema}\`.\`nas_pops\` WHERE nas_id = ?`, [nasId]);
      for (const popId of unique) {
        await manager.query(
          `INSERT INTO \`${schema}\`.\`nas_pops\` (nas_id, pop_id) VALUES (?, ?)`,
          [nasId, popId],
        );
      }
    });
  }
}
