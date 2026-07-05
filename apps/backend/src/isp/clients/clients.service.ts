import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';

@Injectable()
export class ClientsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private inferPersonType(cpfCnpj?: string): string | null {
    const digits = (cpfCnpj || '').replace(/\D/g, '');
    if (digits.length === 11) return 'pf';
    if (digits.length === 14) return 'pj';
    return null;
  }

  private resolvePersonType(dto: { personType?: string; cpfCnpj?: string }): string | null {
    if (dto.personType) return dto.personType;
    return this.inferPersonType(dto.cpfCnpj);
  }

  private async clientColumnExists(schema: string, column: string): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `
      SELECT 1 AS found
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'clients'
        AND COLUMN_NAME = ?
      LIMIT 1
    `,
      [schema, column],
    );
    return !!row;
  }

  async findAll(providerSlug: string, filters?: { search?: string; status?: string; page?: number; limit?: number }) {
    const schema = `provix_isp_${providerSlug}`;
    const page = filters?.page || 1;
    const limit = filters?.limit || 15;
    const offset = (page - 1) * limit;

    let where = 'WHERE 1=1';
    const params: any[] = [];

    if (filters?.status) { where += ' AND c.status = ?'; params.push(filters.status); }
    else { where += " AND c.status != 'cancelled'"; }
    if (filters?.search) { where += ' AND (c.name LIKE ? OR c.email LIKE ? OR c.cpf_cnpj LIKE ?)'; params.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`); }

    const [countResult] = await this.dataSource.query(`SELECT COUNT(*) as total FROM \`${schema}\`.\`clients\` c ${where}`, params);
    const total = countResult.total;

    const data = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`clients\` c ${where} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const totalPages = Math.ceil(total / limit);

    return { data, total, page, limit, totalPages };
  }

  /**
   * API Publica v1 — allow-list de colunas (lista).
   * Revisao: 2026-07-05 — ao adicionar coluna em clients, avaliar se entra aqui.
   * Expostos: id, name, cpf_cnpj, person_type?, email, phone, whatsapp, status,
   * address_city, address_state, address_zip, created_at
   */
  private clientPublicListColumns(hasPersonType: boolean): string {
    return hasPersonType
      ? `
      c.id, c.name, c.cpf_cnpj, c.person_type, c.email, c.phone, c.whatsapp,
      c.status, c.address_city, c.address_state, c.address_zip, c.created_at
    `
      : `
      c.id, c.name, c.cpf_cnpj, c.email, c.phone, c.whatsapp,
      c.status, c.address_city, c.address_state, c.address_zip, c.created_at
    `;
  }

  /**
   * API Publica v1 — allow-list de colunas (detalhe / POST / PATCH response).
   * Revisao: 2026-07-05 — nunca SELECT *; campos internos ficam fora da query.
   * Expostos: id, name, cpf_cnpj, person_type?, email, phone, whatsapp, birth_date,
   * status, endereco completo (sem lat/lng/ibge), address_zone?, notes, created_at
   * Omitidos: asaas_customer_id, created_by, ie_indicador, nfcom_automatica,
   * address_lat, address_lng, address_ibge_code, updated_at
   */
  private async clientPublicDetailColumns(schema: string): Promise<string> {
    const hasPersonType = await this.clientColumnExists(schema, 'person_type');
    const hasAddressZone = await this.clientColumnExists(schema, 'address_zone');

    const parts = [
      'c.id',
      'c.name',
      'c.cpf_cnpj',
      ...(hasPersonType ? ['c.person_type'] : []),
      'c.email',
      'c.phone',
      'c.whatsapp',
      'c.birth_date',
      'c.status',
      'c.address_street',
      'c.address_number',
      'c.address_complement',
      'c.address_neighborhood',
      'c.address_city',
      'c.address_state',
      ...(hasAddressZone ? ['c.address_zone'] : []),
      'c.address_zip',
      'c.notes',
      'c.created_at',
    ];

    return parts.join(', ');
  }

  async findAllPublic(
    providerSlug: string,
    filters?: {
      search?: string;
      status?: string;
      personType?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const schema = `provix_isp_${providerSlug}`;
    const page = filters?.page || 1;
    const limit = filters?.limit || 20;
    const offset = (page - 1) * limit;
    const hasPersonType = await this.clientColumnExists(schema, 'person_type');

    const listColumns = this.clientPublicListColumns(hasPersonType);

    let join = '';
    let where = 'WHERE 1=1';
    const params: any[] = [];

    if (filters?.status) {
      where += ' AND c.status = ?';
      params.push(filters.status);
    } else {
      where += " AND c.status != 'cancelled'";
    }

    if (filters?.personType) {
      if (!hasPersonType) {
        throw new BadRequestException('Filtro person_type indisponivel neste provedor');
      }
      where += ' AND c.person_type = ?';
      params.push(filters.personType);
    }

    if (filters?.search) {
      join = `LEFT JOIN \`${schema}\`.\`contracts\` ct ON ct.client_id = c.id`;
      where += ' AND (c.name LIKE ? OR c.email LIKE ? OR c.cpf_cnpj LIKE ? OR ct.pppoe_username LIKE ?)';
      const like = `%${filters.search}%`;
      params.push(like, like, like, like);
    }

    const fromClause = `\`${schema}\`.\`clients\` c ${join}`;

    const countSql = filters?.search
      ? `SELECT COUNT(DISTINCT c.id) AS total FROM ${fromClause} ${where}`
      : `SELECT COUNT(*) AS total FROM ${fromClause} ${where}`;

    const [countResult] = await this.dataSource.query(countSql, params);
    const total = Number(countResult.total);

    const dataSql = `
      SELECT DISTINCT ${listColumns}
      FROM ${fromClause}
      ${where}
      ORDER BY c.created_at DESC
      LIMIT ? OFFSET ?
    `;
    const data = await this.dataSource.query(dataSql, [...params, limit, offset]);
    const totalPages = Math.ceil(total / limit);

    return { data, total, page, limit, totalPages };
  }

  async findOnePublic(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const detailColumns = await this.clientPublicDetailColumns(schema);
    const [client] = await this.dataSource.query(
      `
      SELECT ${detailColumns}
      FROM \`${schema}\`.\`clients\` c
      WHERE c.id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!client) throw new NotFoundException('Cliente não encontrado');
    return client;
  }

  async findOne(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [client] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`clients\` WHERE id = ?`, [id]);
    if (!client) throw new NotFoundException('Cliente não encontrado');
    return client;
  }

  async create(providerSlug: string, dto: CreateClientDto, createdBy: string) {
    const schema = `provix_isp_${providerSlug}`;
    try {
      const result = await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`clients\` (name, cpf_cnpj, person_type, email, phone, whatsapp, birth_date, status, address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_ibge_code, address_zone, address_zip, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dto.name,
          dto.cpfCnpj || null,
          this.resolvePersonType(dto),
          dto.email || null,
          dto.phone || null,
          dto.whatsapp || null,
          dto.birthDate || null,
          dto.status || 'active',
          dto.addressStreet || null,
          dto.addressNumber || null,
          dto.addressComplement || null,
          dto.addressNeighborhood || null,
          dto.addressCity || null,
          dto.addressState || null,
          dto.addressIbgeCode || null,
          dto.addressZone || null,
          dto.addressZip || null,
          dto.notes || null,
          createdBy,
        ],
      );
      return this.findOne(providerSlug, result.insertId);
    } catch (error: any) {
      if (error.errno === 1062) throw new ConflictException('Já existe um cliente com esses dados.');
      throw error;
    }
  }

  async update(providerSlug: string, id: number, dto: UpdateClientDto) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);
    const fields: string[] = [];
    const values: any[] = [];
    if (dto.name) { fields.push('name = ?'); values.push(dto.name); }
    if (dto.cpfCnpj !== undefined) { fields.push('cpf_cnpj = ?'); values.push(dto.cpfCnpj); }
    if (dto.personType !== undefined) {
      fields.push('person_type = ?');
      values.push(dto.personType || this.inferPersonType(dto.cpfCnpj) || null);
    } else if (dto.cpfCnpj !== undefined) {
      fields.push('person_type = ?');
      values.push(this.inferPersonType(dto.cpfCnpj));
    }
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
    if (dto.addressIbgeCode !== undefined) { fields.push('address_ibge_code = ?'); values.push(dto.addressIbgeCode || null); }
    if (dto.addressZone !== undefined) { fields.push('address_zone = ?'); values.push(dto.addressZone || null); }
    if (dto.addressZip !== undefined) { fields.push('address_zip = ?'); values.push(dto.addressZip); }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }
    if (fields.length > 0) {
      values.push(id);
      await this.dataSource.query(`UPDATE \`${schema}\`.\`clients\` SET ${fields.join(', ')} WHERE id = ?`, values);
    }
    return this.findOne(providerSlug, id);
  }

  async canDelete(providerSlug: string, id: number) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);

    const contracts = await this.dataSource.query(
      `SELECT id, status, pppoe_username FROM \`${schema}\`.\`contracts\` WHERE client_id = ? AND status = 'active' LIMIT 1`,
      [id],
    );

    if (contracts.length > 0) {
      return {
        can_delete: false,
        reason: 'Cliente possui contrato ativo',
        contract_id: contracts[0].id,
        pppoe_username: contracts[0].pppoe_username,
      };
    }

    return { can_delete: true };
  }

  async checkCpf(providerSlug: string, cpf: string) {
    const cpfClean = (cpf || '').replace(/\D/g, '');
    if (!cpfClean || cpfClean.length < 11) return { exists: false };

    const schema = `provix_isp_${providerSlug}`;
    const [existing] = await this.dataSource.query(
      `
      SELECT
        cl.id, cl.name, cl.cpf_cnpj,
        ct.id AS contract_id, ct.status AS contract_status
      FROM \`${schema}\`.\`clients\` cl
      LEFT JOIN \`${schema}\`.\`contracts\` ct ON ct.client_id = cl.id
      WHERE REPLACE(REPLACE(REPLACE(cl.cpf_cnpj, '.', ''), '-', ''), '/', '') = ?
        AND cl.status != 'cancelled'
      ORDER BY ct.id DESC
      LIMIT 1
    `,
      [cpfClean],
    );

    if (!existing) return { exists: false };

    return {
      exists: true,
      client_id: existing.id,
      client_name: existing.name,
      cpf_cnpj: existing.cpf_cnpj,
      contract_id: existing.contract_id,
      contract_status: existing.contract_status,
    };
  }

  async remove(providerSlug: string, id: number) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);

    const [activeContract] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.\`contracts\` WHERE client_id = ? AND status = 'active' LIMIT 1`,
      [id],
    );

    if (activeContract) {
      throw new BadRequestException(
        `Cliente possui contrato ativo (#${activeContract.id}). Cancele o contrato antes de excluir.`,
      );
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`clients\` SET status = 'cancelled', updated_at = NOW() WHERE id = ?`,
      [id],
    );
    return { message: 'Cliente excluido com sucesso' };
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

  async globalSearch(providerSlug: string, query: string) {
    const schema = `provix_isp_${providerSlug}`;
    const q = query.replace(/[#%_]/g, '').trim();
    if (q.length < 2) return [];

    const isNumeric = /^\d+$/.test(q);
    const like = `%${q}%`;
    const prefix = `${q}%`;

    const sql = `
      SELECT DISTINCT
        cl.id           AS client_id,
        cl.name         AS client_name,
        cl.phone,
        cl.cpf_cnpj,
        ct.id           AS contract_id,
        ct.pppoe_username,
        ct.status       AS contract_status,
        sp.name         AS plan_name
      FROM \`${schema}\`.clients cl
      LEFT JOIN \`${schema}\`.contracts ct ON ct.client_id = cl.id
      LEFT JOIN \`${schema}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE cl.status != 'cancelled'
        AND (
          cl.name LIKE ?
          OR cl.phone LIKE ?
          OR cl.cpf_cnpj LIKE ?
          OR ct.pppoe_username LIKE ?
          ${isNumeric ? 'OR ct.id = ?' : ''}
        )
      ORDER BY
        CASE WHEN cl.name LIKE ? THEN 0 ELSE 1 END,
        cl.name ASC
      LIMIT 8
    `;

    const params = isNumeric
      ? [like, like, like, like, parseInt(q, 10), prefix]
      : [like, like, like, like, prefix];

    return this.dataSource.query(sql, params);
  }
}
