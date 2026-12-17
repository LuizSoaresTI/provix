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

  /** Coluna address_zip e VARCHAR(9): 00000-000. Ponto, espaco e "CEP" nao entram. */
  private normalizeAddressZip(value?: string | null): string | null {
    const raw = String(value || '').trim();
    if (!raw) return null;
    const digits = raw.replace(/\D/g, '');
    if (digits.length !== 8) {
      throw new BadRequestException('CEP invalido. Informe 8 numeros, no formato 00000-000.');
    }
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }

  private normalizeInscricaoEstadual(value?: string | null): string | null {
    const digits = String(value || '').replace(/\D/g, '');
    return digits ? digits.slice(0, 14) : null;
  }

  private normalizeRg(value?: string | null): string | null {
    const text = String(value || '').trim().replace(/\s+/g, ' ');
    return text ? text.slice(0, 30) : null;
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

    if (filters?.status && filters.status !== 'all') {
      where += ' AND c.status = ?';
      params.push(filters.status);
    } else if (filters?.status !== 'all') {
      where += " AND c.status != 'cancelled'";
    }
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
   * Omitidos: asaas_customer_id, created_by, ie_indicador, inscricao_estadual,
   * nfcom_automatica,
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
    // QueryRunner: INSERT + SELECT na mesma conexao MaxScale (evita "Cliente nao encontrado"
    // quando o pool pega outra conexao e o readwritesplit le a replica antes do lag=0).
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    try {
      const personType = this.resolvePersonType(dto);
      const inscricaoEstadual = personType === 'pj'
        ? this.normalizeInscricaoEstadual(dto.inscricaoEstadual)
        : null;
      const hasRg = await this.clientColumnExists(schema, 'rg');
      const result = await qr.query(
        `INSERT INTO \`${schema}\`.\`clients\` (name, cpf_cnpj, person_type, email, phone, whatsapp, birth_date${hasRg ? ', rg' : ''}, status, address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_ibge_code, address_zone, address_zip, address_lat, address_lng, notes, inscricao_estadual, ie_indicador, created_by) VALUES (?, ?, ?, ?, ?, ?, ?${hasRg ? ', ?' : ''}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dto.name,
          dto.cpfCnpj || null,
          personType,
          dto.email || null,
          dto.phone || null,
          dto.whatsapp || null,
          dto.birthDate || null,
          ...(hasRg ? [this.normalizeRg(dto.rg)] : []),
          dto.status || 'active',
          dto.addressStreet || null,
          dto.addressNumber || null,
          dto.addressComplement || null,
          dto.addressNeighborhood || null,
          dto.addressCity || null,
          dto.addressState || null,
          dto.addressIbgeCode || null,
          dto.addressZone || null,
          this.normalizeAddressZip(dto.addressZip),
          dto.addressLat ?? null,
          dto.addressLng ?? null,
          dto.notes || null,
          inscricaoEstadual,
          inscricaoEstadual ? 'contribuinte' : 'nao_contribuinte',
          createdBy,
        ],
      );
      const insertId = result.insertId;
      let client: any;
      for (let attempt = 0; attempt < 5; attempt++) {
        const rows = await qr.query(
          `SELECT * FROM \`${schema}\`.\`clients\` WHERE id = ? LIMIT 1`,
          [insertId],
        );
        client = rows[0];
        if (client) break;
        await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
      }
      if (!client) throw new NotFoundException('Cliente não encontrado');
      return client;
    } catch (error: any) {
      if (error.errno === 1062) throw new ConflictException('Já existe um cliente com esses dados.');
      throw error;
    } finally {
      await qr.release();
    }
  }

  async update(providerSlug: string, id: number, dto: UpdateClientDto) {
    const schema = `provix_isp_${providerSlug}`;
    const existing = await this.findOne(providerSlug, id);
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
    if (dto.rg !== undefined && (await this.clientColumnExists(schema, 'rg'))) {
      fields.push('rg = ?');
      values.push(this.normalizeRg(dto.rg));
    }
    if (dto.status) { fields.push('status = ?'); values.push(dto.status); }
    if (dto.addressStreet !== undefined) { fields.push('address_street = ?'); values.push(dto.addressStreet); }
    if (dto.addressNumber !== undefined) { fields.push('address_number = ?'); values.push(dto.addressNumber); }
    if (dto.addressComplement !== undefined) { fields.push('address_complement = ?'); values.push(dto.addressComplement); }
    if (dto.addressNeighborhood !== undefined) { fields.push('address_neighborhood = ?'); values.push(dto.addressNeighborhood); }
    if (dto.addressCity !== undefined) { fields.push('address_city = ?'); values.push(dto.addressCity); }
    if (dto.addressState !== undefined) { fields.push('address_state = ?'); values.push(dto.addressState); }
    if (dto.addressIbgeCode !== undefined) { fields.push('address_ibge_code = ?'); values.push(dto.addressIbgeCode || null); }
    if (dto.addressZone !== undefined) { fields.push('address_zone = ?'); values.push(dto.addressZone || null); }
    if (dto.addressZip !== undefined) { fields.push('address_zip = ?'); values.push(this.normalizeAddressZip(dto.addressZip)); }
    if (dto.addressLat !== undefined) { fields.push('address_lat = ?'); values.push(dto.addressLat ?? null); }
    if (dto.addressLng !== undefined) { fields.push('address_lng = ?'); values.push(dto.addressLng ?? null); }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }
    const nextPerson = dto.personType !== undefined
      ? (dto.personType || this.inferPersonType(dto.cpfCnpj) || null)
      : dto.cpfCnpj !== undefined
        ? this.inferPersonType(dto.cpfCnpj)
        : existing.person_type;
    if (dto.inscricaoEstadual !== undefined || (dto.personType !== undefined && nextPerson !== 'pj')) {
      const inscricaoEstadual = nextPerson === 'pj'
        ? this.normalizeInscricaoEstadual(
          dto.inscricaoEstadual !== undefined ? dto.inscricaoEstadual : existing.inscricao_estadual,
        )
        : null;
      fields.push('inscricao_estadual = ?');
      values.push(inscricaoEstadual);
      if (inscricaoEstadual) {
        fields.push('ie_indicador = ?');
        values.push('contribuinte');
      } else if (existing.ie_indicador === 'contribuinte') {
        fields.push('ie_indicador = ?');
        values.push('nao_contribuinte');
      }
    }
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

  private globalSearchSelectSql(schema: string, preferContractId?: number | null): string {
    const preferSql =
      preferContractId != null
        ? `WHEN c2.id = ? THEN 0`
        : `WHEN c2.pppoe_username LIKE ? THEN 0`;

    return `
      SELECT
        cl.id                    AS client_id,
        cl.name                  AS client_name,
        cl.status                AS client_status,
        cl.phone,
        cl.email,
        cl.cpf_cnpj,
        cl.address_street,
        cl.address_number,
        cl.address_complement,
        cl.address_neighborhood,
        cl.address_city,
        cl.address_state,
        cl.address_zip,
        ct.id                    AS contract_id,
        ct.pppoe_username,
        ct.status                AS contract_status
      FROM \`${schema}\`.clients cl
      LEFT JOIN \`${schema}\`.contracts ct ON ct.id = (
        SELECT c2.id
        FROM \`${schema}\`.contracts c2
        WHERE c2.client_id = cl.id
        ORDER BY
          CASE
            ${preferSql}
            WHEN c2.status = 'active' THEN 1
            WHEN c2.status = 'suspended' THEN 2
            WHEN c2.status = 'inactive' THEN 3
            ELSE 4
          END,
          c2.id DESC
        LIMIT 1
      )
    `;
  }

  async globalSearch(providerSlug: string, query: string) {
    const schema = `provix_isp_${providerSlug}`;
    // Permite #230; nao remove _ (comum em login PPPoE)
    const q = query.trim().replace(/^#+/, '');
    const digits = q.replace(/\D/g, '');
    const isNumeric = /^\d+$/.test(q);

    if (isNumeric ? q.length < 1 : q.length < 2) return [];

    const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&');
    const like = `%${escapeLike(q)}%`;
    const prefix = `${escapeLike(q)}%`;
    const numericId = isNumeric ? parseInt(q, 10) : NaN;

    // 1) ID puro (ex.: 230 / #230): match EXATO de contrato — sem LIKE parcial
    if (isNumeric && !Number.isNaN(numericId)) {
      const byContract = await this.dataSource.query(
        `
        ${this.globalSearchSelectSql(schema, numericId)}
        WHERE EXISTS (
            SELECT 1
            FROM \`${schema}\`.contracts cx
            WHERE cx.client_id = cl.id
              AND cx.id = ?
          )
        LIMIT 1
        `,
        [numericId, numericId],
      );
      if (byContract.length) return byContract;

      // 2) Sem contrato com esse ID → tenta ID do cliente (exato)
      const byClient = await this.dataSource.query(
        `
        ${this.globalSearchSelectSql(schema, null)}
        WHERE cl.id = ?
        LIMIT 1
        `,
        [like, numericId],
      );
      if (byClient.length) return byClient;

      // 3) Login / CPF / telefone com igualdade (nao substring)
      const byExactContact = await this.dataSource.query(
        `
        ${this.globalSearchSelectSql(schema, null)}
        WHERE (
            EXISTS (
              SELECT 1 FROM \`${schema}\`.contracts cx
              WHERE cx.client_id = cl.id
                AND (
                  cx.pppoe_username = ?
                  OR IFNULL(cx.mac_address, '') = ?
                  OR IFNULL(cx.ip_address, '') = ?
                )
            )
            OR REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(cl.cpf_cnpj,''), '.', ''), '-', ''), '/', ''), ' ', '') = ?
            OR REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(cl.phone,''), '(', ''), ')', ''), '-', ''), ' ', '') = ?
            OR REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(cl.whatsapp,''), '(', ''), ')', ''), '-', ''), ' ', '') = ?
            OR cl.email = ?
          )
        ORDER BY cl.name ASC
        LIMIT 5
        `,
        [like, q, q, q, digits, digits, digits, q],
      );
      if (byExactContact.length) return byExactContact;

      return [];
    }

    // Texto / CPF mascarado / login: busca ampla, um resultado por cliente
    const sql = `
      ${this.globalSearchSelectSql(schema, null)}
      WHERE (
          cl.name LIKE ?
          OR cl.email LIKE ?
          OR cl.phone LIKE ?
          OR cl.whatsapp LIKE ?
          OR cl.cpf_cnpj LIKE ?
          OR EXISTS (
            SELECT 1
            FROM \`${schema}\`.contracts cx
            WHERE cx.client_id = cl.id
              AND (
                cx.pppoe_username LIKE ?
                OR IFNULL(cx.mac_address, '') LIKE ?
                OR IFNULL(cx.ip_address, '') LIKE ?
              )
          )
          ${digits.length >= 8 ? `OR REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(cl.cpf_cnpj,''), '.', ''), '-', ''), '/', ''), ' ', '') = ?
            OR REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(cl.phone,''), '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?
            OR REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(cl.whatsapp,''), '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?` : ''}
        )
      ORDER BY
        CASE
          WHEN cl.name LIKE ? THEN 0
          WHEN EXISTS (
            SELECT 1 FROM \`${schema}\`.contracts cx
            WHERE cx.client_id = cl.id AND cx.pppoe_username LIKE ?
          ) THEN 1
          ELSE 2
        END,
        cl.name ASC
      LIMIT 10
    `;

    const params: Array<string | number> = [like, like, like, like, like, like, like, like, like];
    if (digits.length >= 8) {
      params.push(digits, `%${digits}%`, `%${digits}%`);
    }
    params.push(prefix, like);

    return this.dataSource.query(sql, params);
  }
}
