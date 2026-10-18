import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreatePopDto } from './dto/create-pop.dto';
import { UpdatePopDto } from './dto/update-pop.dto';

@Injectable()
export class PopsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async findAllPublic(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(
      `SELECT id, name FROM \`${schema}\`.\`pops\` WHERE is_active = 1 ORDER BY name ASC`,
    );
  }

  async findAll(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(`SELECT * FROM \`${schema}\`.\`pops\` ORDER BY name ASC`);
  }

  async findOne(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [pop] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`pops\` WHERE id = ?`, [id]);
    if (!pop) throw new NotFoundException('POP não encontrado');
    return pop;
  }

  async create(providerSlug: string, dto: CreatePopDto) {
    const schema = `provix_isp_${providerSlug}`;
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`pops\` (name, description, address, city, lat, lng) VALUES (?, ?, ?, ?, ?, ?)`,
      [dto.name, dto.description || null, dto.address || null, dto.city || null, dto.lat || null, dto.lng || null]
    );
    return this.findOne(providerSlug, result.insertId);
  }

  async update(providerSlug: string, id: string, dto: UpdatePopDto) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);
    const fields: string[] = [];
    const values: any[] = [];
    if (dto.name) { fields.push('name = ?'); values.push(dto.name); }
    if (dto.description !== undefined) { fields.push('description = ?'); values.push(dto.description); }
    if (dto.address !== undefined) { fields.push('address = ?'); values.push(dto.address); }
    if (dto.city !== undefined) { fields.push('city = ?'); values.push(dto.city); }
    if (dto.lat !== undefined) { fields.push('lat = ?'); values.push(dto.lat); }
    if (dto.lng !== undefined) { fields.push('lng = ?'); values.push(dto.lng); }
    if (dto.emiteNfcom !== undefined) { fields.push('emite_nfcom = ?'); values.push(dto.emiteNfcom ? 1 : 0); }
    if (fields.length > 0) { values.push(id); await this.dataSource.query(`UPDATE \`${schema}\`.\`pops\` SET ${fields.join(', ')} WHERE id = ?`, values); }
    return this.findOne(providerSlug, id);
  }

  async toggleStatus(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    const pop = await this.findOne(providerSlug, id);
    const newStatus = pop.is_active ? 0 : 1;
    await this.dataSource.query(`UPDATE \`${schema}\`.\`pops\` SET is_active = ? WHERE id = ?`, [newStatus, id]);
    return this.findOne(providerSlug, id);
  }
}
