import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';

@Injectable()
export class ClientsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async findAll(providerSlug: string, filters?: { search?: string; status?: string; page?: number; limit?: number }) {
    const schema = `provix_isp_${providerSlug}`;
    const page = filters?.page || 1;
    const limit = filters?.limit || 15;
    const offset = (page - 1) * limit;

    let where = 'WHERE 1=1';
    const params: any[] = [];

    if (filters?.status) { where += ' AND c.status = ?'; params.push(filters.status); }
    if (filters?.search) { where += ' AND (c.name LIKE ? OR c.email LIKE ? OR c.cpf_cnpj LIKE ?)'; params.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`); }

    const [countResult] = await this.dataSource.query(`SELECT COUNT(*) as total FROM \`${schema}\`.\`clients\` c ${where}`, params);
    const total = countResult.total;

    const data = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`clients\` c ${where} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const totalPages = Math.ceil(total / limit);

    return { data, total, page, limit, totalPages };
  }

  async findOne(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    const [client] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`clients\` WHERE id = ?`, [id]);
    if (!client) throw new NotFoundException('Cliente não encontrado');
    return client;
  }

  async create(providerSlug: string, dto: CreateClientDto, createdBy: string) {
    const schema = `provix_isp_${providerSlug}`;
    const id = uuidv4();
    try {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`clients\` (id, name, cpf_cnpj, email, phone, whatsapp, birth_date, status, address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_zip, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, dto.name, dto.cpfCnpj || null, dto.email || null, dto.phone || null, dto.whatsapp || null, dto.birthDate || null, dto.status || 'active', dto.addressStreet || null, dto.addressNumber || null, dto.addressComplement || null, dto.addressNeighborhood || null, dto.addressCity || null, dto.addressState || null, dto.addressZip || null, dto.notes || null, createdBy]
      );
      return this.findOne(providerSlug, id);
    } catch (error: any) {
      if (error.errno === 1062) throw new ConflictException('Já existe um cliente com esses dados.');
      throw error;
    }
  }

  async update(providerSlug: string, id: string, dto: UpdateClientDto) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);
    const fields: string[] = [];
    const values: any[] = [];
    if (dto.name) { fields.push('name = ?'); values.push(dto.name); }
    if (dto.cpfCnpj !== undefined) { fields.push('cpf_cnpj = ?'); values.push(dto.cpfCnpj); }
    if (dto.email !== undefined) { fields.push('email = ?'); values.push(dto.email); }
    if (dto.phone !== undefined) { fields.push('phone = ?'); values.push(dto.phone); }
    if (dto.whatsapp !== undefined) { fields.push('whatsapp = ?'); values.push(dto.whatsapp); }
    if (dto.birthDate !== undefined) { fields.push('birth_date = ?'); values.push(dto.birthDate); }
    if (dto.status) { fields.push('status = ?'); values.push(dto.status); }
    if (dto.addressStreet !== undefined) { fields.push('address_street = ?'); values.push(dto.addressStreet); }
    if (dto.addressNumber !== undefined) { fields.push('address_number = ?'); values.push(dto.addressNumber); }
    if (dto.addressComplement !== undefined) { fields.push('address_complement = ?'); values.push(dto.addressComplement); }
    if (dto.addressNeighborhood !== undefined) { fields.push('address_neighborhood = ?'); values.push(dto.addressNeighborhood); }
    if (dto.addressCity !== undefined) { fields.push('address_city = ?'); values.push(dto.addressCity); }
    if (dto.addressState !== undefined) { fields.push('address_state = ?'); values.push(dto.addressState); }
    if (dto.addressZip !== undefined) { fields.push('address_zip = ?'); values.push(dto.addressZip); }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }
    if (fields.length > 0) {
      values.push(id);
      await this.dataSource.query(`UPDATE \`${schema}\`.\`clients\` SET ${fields.join(', ')} WHERE id = ?`, values);
    }
    return this.findOne(providerSlug, id);
  }

  async remove(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);
    await this.dataSource.query(`UPDATE \`${schema}\`.\`clients\` SET status = 'cancelled' WHERE id = ?`, [id]);
    return { message: 'Cliente cancelado com sucesso' };
  }

  async getStats(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    const [r] = await this.dataSource.query(`SELECT COUNT(*) as total, SUM(status='active') as active, SUM(status='inactive') as inactive, SUM(status='suspended') as suspended, SUM(status='cancelled') as cancelled FROM \`${schema}\`.\`clients\``);
    return { total: +r.total, active: +r.active, inactive: +r.inactive, suspended: +r.suspended, cancelled: +r.cancelled };
  }

  async getTechnicians(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(`
      SELECT id, name, job_title AS role, phone
      FROM \`${schema}\`.\`isp_users\`
      WHERE (COALESCE(active, is_active) = 1)
        AND role IN ('technician', 'admin')
      ORDER BY name ASC
    `);
  }
}
