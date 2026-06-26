import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';
import { CreateNasDto } from './dto/create-nas.dto';
import { UpdateNasDto } from './dto/update-nas.dto';
import { MikrotikService, MIKROTIK_SUSPENDED_PROFILE, mikrotikVpnOptionsFromNas } from './mikrotik.service';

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
      `INSERT INTO \`${schema}\`.\`nas\` (pop_id, name, type, host, port, username, password_encrypted, radius_secret, radius_port, blocking_profile, blocking_pool, notes, emite_nfcom) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [dto.popId || null, dto.name, dto.type, dto.host, dto.port || 8728, dto.username || null, encPass, encRadius, dto.radiusPort || 1812, dto.blockingProfile || 'bloqueio', dto.blockingPool || '10.24.0.0/22', dto.notes || null, dto.emiteNfcom !== false ? 1 : 0]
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
    if (dto.emiteNfcom !== undefined) { fields.push('emite_nfcom = ?'); values.push(dto.emiteNfcom ? 1 : 0); }
    if (fields.length > 0) { values.push(id); await this.dataSource.query(`UPDATE \`${schema}\`.\`nas\` SET ${fields.join(', ')} WHERE id = ?`, values); }
    return this.findOne(providerSlug, id);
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
