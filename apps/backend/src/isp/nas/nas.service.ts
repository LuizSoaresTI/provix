import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';
import { CreateNasDto } from './dto/create-nas.dto';
import { UpdateNasDto } from './dto/update-nas.dto';
import { MikrotikService, MIKROTIK_SUSPENDED_PROFILE, mikrotikVpnOptionsFromNas } from './mikrotik.service';
import {
  isAssignableFixedHostIp,
  isIpInRange,
  isValidIpv4,
  listAssignableIpsInRange,
  listAvailableIpsInRange,
} from './fixed-ip-pool.util';

@Injectable()
export class NasService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private mikrotikService: MikrotikService,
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

  async findAll(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(`SELECT n.*, p.name as pop_name FROM \`${schema}\`.\`nas\` n LEFT JOIN \`${schema}\`.\`pops\` p ON n.pop_id = p.id ORDER BY n.name ASC`);
  }

  async findByPop(providerSlug: string, popId: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(`SELECT id, name, type, host, is_active FROM \`${schema}\`.\`nas\` WHERE pop_id = ? AND is_active = 1`, [popId]);
  }

  async findOne(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [nas] = await this.dataSource.query(`SELECT n.*, p.name as pop_name FROM \`${schema}\`.\`nas\` n LEFT JOIN \`${schema}\`.\`pops\` p ON n.pop_id = p.id WHERE n.id = ?`, [id]);
    if (!nas) throw new NotFoundException('NAS não encontrado');
    return nas;
  }

  async create(providerSlug: string, dto: CreateNasDto) {
    const schema = `provix_isp_${providerSlug}`;
    const encPass = dto.password ? this.encryptPassword(dto.password) : null;
    const encRadius = dto.radiusSecret ? this.encryptPassword(dto.radiusSecret) : null;

    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`nas\` (pop_id, name, type, host, radius_incoming_host, radius_mac_check, port, username, password_encrypted, radius_secret, radius_port, blocking_profile, blocking_pool, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dto.popId || null,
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
        dto.notes || null,
      ],
    );
    const id = result.insertId;

    // Se Mikrotik API, testar e configurar
    if (dto.type === 'mikrotik_api' && dto.username && dto.password) {
      try {
        const testResult = await this.mikrotikService.testConnection(dto.host, dto.port || 8728, dto.username, dto.password);
        const status = testResult.success ? 'online' : 'error';
        await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET last_check_at = NOW(), last_check_status = ? WHERE id = ?`, [status, id]);

        if (testResult.success) {
          await this.mikrotikService.ensureSuspensionSetup(dto.host, dto.port || 8728, dto.username, dto.password);
          const plans = await this.dataSource.query(`SELECT name, download_mbps as downloadMbps, upload_mbps as uploadMbps, mikrotik_profile as mikrotikProfile FROM \`${schema}\`.\`service_plans\` WHERE is_active = 1`);
          if (plans.length > 0) await this.mikrotikService.syncPlans(dto.host, dto.port || 8728, dto.username, dto.password, plans);
          await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET last_sync_at = NOW() WHERE id = ?`, [id]);
        }
      } catch (e) {
        await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET last_check_status = 'error' WHERE id = ?`, [id]);
      }
    }

    return this.findOne(providerSlug, id);
  }

  async update(providerSlug: string, id: string, dto: UpdateNasDto) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);
    const fields: string[] = [];
    const values: any[] = [];
    if (dto.popId !== undefined) { fields.push('pop_id = ?'); values.push(dto.popId); }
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
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }
    if (dto.connectionType !== undefined) { fields.push('connection_type = ?'); values.push(dto.connectionType); }
    if (dto.vpnTunnelIp !== undefined) { fields.push('vpn_tunnel_ip = ?'); values.push(dto.vpnTunnelIp); }
    if (dto.fixedIpRangeStart !== undefined) { fields.push('fixed_ip_range_start = ?'); values.push(dto.fixedIpRangeStart || null); }
    if (dto.fixedIpRangeEnd !== undefined) { fields.push('fixed_ip_range_end = ?'); values.push(dto.fixedIpRangeEnd || null); }
    if (fields.length > 0) { values.push(id); await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET ${fields.join(', ')} WHERE id = ?`, values); }
    return this.findOne(providerSlug, id);
  }

  async remove(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);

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
    if (nas.type !== 'mikrotik_api') throw new BadRequestException('Teste de conexão disponível apenas para Mikrotik API');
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
    const plans = await this.dataSource.query(`SELECT name, download_mbps as downloadMbps, upload_mbps as uploadMbps, mikrotik_profile as mikrotikProfile FROM \`${schema}\`.\`service_plans\` WHERE is_active = 1`);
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
}
