import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateServiceOrderDto } from './dto/create-service-order.dto';
import { UpdateServiceOrderDto } from './dto/update-service-order.dto';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';

@Injectable()
export class ServiceOrdersService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private activityLogsService: ActivityLogsService,
  ) {}

  async findAll(providerSlug: string, filters?: { clientId?: string; contractId?: string; status?: string; type?: string; page?: number; limit?: number }) {
    const schema = `provix_isp_${providerSlug}`;
    const page = filters?.page || 1;
    const limit = filters?.limit || 15;
    const offset = (page - 1) * limit;
    let where = 'WHERE 1=1';
    const params: any[] = [];
    if (filters?.clientId) { where += ' AND o.client_id = ?'; params.push(filters.clientId); }
    if (filters?.contractId) { where += ' AND o.contract_id = ?'; params.push(filters.contractId); }
    if (filters?.status) { where += ' AND o.status = ?'; params.push(filters.status); }
    if (filters?.type) { where += ' AND o.type = ?'; params.push(filters.type); }

    const [cnt] = await this.dataSource.query(`SELECT COUNT(*) as total FROM \`${schema}\`.\`service_orders\` o ${where}`, params);
    const data = await this.dataSource.query(
      `SELECT o.*, c.name as client_name FROM \`${schema}\`.\`service_orders\` o LEFT JOIN \`${schema}\`.\`clients\` c ON o.client_id = c.id ${where} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    return { data, total: +cnt.total, page, limit, totalPages: Math.ceil(+cnt.total / limit) };
  }

  async findOne(providerSlug: string, id: number) {
    const schema = `provix_isp_${providerSlug}`;
    const [os] = await this.dataSource.query(`SELECT o.*, c.name as client_name FROM \`${schema}\`.\`service_orders\` o LEFT JOIN \`${schema}\`.\`clients\` c ON o.client_id = c.id WHERE o.id = ?`, [id]);
    if (!os) throw new NotFoundException('OS não encontrada');
    return os;
  }

  async findByClient(providerSlug: string, clientId: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(`SELECT * FROM \`${schema}\`.\`service_orders\` WHERE client_id = ? ORDER BY created_at DESC`, [clientId]);
  }

  async findByContract(providerSlug: string, contractId: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(`SELECT * FROM \`${schema}\`.\`service_orders\` WHERE contract_id = ? ORDER BY created_at DESC`, [contractId]);
  }

  async create(providerSlug: string, dto: CreateServiceOrderDto, userId?: string, ipAddress?: string) {
    const schema = `provix_isp_${providerSlug}`;
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`service_orders\` (contract_id, client_id, type, priority, technician_id, technician_name, scheduled_at, description, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [dto.contractId || null, dto.clientId, dto.type, dto.priority || 'normal', dto.technicianId || null, dto.technicianName || null, dto.scheduledAt || null, dto.description || null, dto.notes || null]
    );

    const os = await this.findOne(providerSlug, result.insertId);
    await this.activityLogsService.log(providerSlug, {
      clientId: dto.clientId,
      contractId: dto.contractId || undefined,
      application: 'provix',
      userId,
      relatedObject: `OS #${os.id}`,
      action: `OS #${os.id} aberta — Tipo: ${dto.type}`,
      ipAddress,
    });

    return os;
  }

  async update(providerSlug: string, id: number, dto: UpdateServiceOrderDto) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);
    const fields: string[] = [];
    const values: any[] = [];
    if (dto.status) { fields.push('status = ?'); values.push(dto.status); if (dto.status === 'concluida' && !dto.concludedAt) { fields.push('concluded_at = NOW()'); } }
    if (dto.priority) { fields.push('priority = ?'); values.push(dto.priority); }
    if (dto.technicianId !== undefined) { fields.push('technician_id = ?'); values.push(dto.technicianId); }
    if (dto.technicianName !== undefined) { fields.push('technician_name = ?'); values.push(dto.technicianName); }
    if (dto.scheduledAt !== undefined) { fields.push('scheduled_at = ?'); values.push(dto.scheduledAt); }
    if (dto.concludedAt) { fields.push('concluded_at = ?'); values.push(dto.concludedAt); }
    if (dto.description !== undefined) { fields.push('description = ?'); values.push(dto.description); }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }
    if (fields.length > 0) { values.push(id); await this.dataSource.query(`UPDATE \`${schema}\`.\`service_orders\` SET ${fields.join(', ')} WHERE id = ?`, values); }
    return this.findOne(providerSlug, id);
  }

  async getStats(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    const [r] = await this.dataSource.query(`SELECT COUNT(*) as total, SUM(status='aberta') as aberta, SUM(status='em_andamento') as em_andamento, SUM(status='concluida') as concluida, SUM(status='cancelada') as cancelada FROM \`${schema}\`.\`service_orders\``);
    return { total: +r.total, aberta: +r.aberta || 0, em_andamento: +r.em_andamento || 0, concluida: +r.concluida || 0, cancelada: +r.cancelada || 0 };
  }
}
