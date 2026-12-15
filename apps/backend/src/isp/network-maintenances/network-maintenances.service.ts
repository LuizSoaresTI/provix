import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SaveNetworkMaintenanceDto } from './dto/save-network-maintenance.dto';

type Targets = {
  popIds: number[];
  nasIds: number[];
  oltIds: number[];
  cities: string[];
  neighborhoods: string[];
  streets: string[];
};

type AddressScope = {
  city: string | null;
  neighborhood: string | null;
  street: string | null;
};

type ContractScope = AddressScope & {
  popId: number | null;
  nasId: number | null;
  oltIds: number[];
};

const EMPTY_TARGETS: Targets = {
  popIds: [],
  nasIds: [],
  oltIds: [],
  cities: [],
  neighborhoods: [],
  streets: [],
};

const SELECT_ROW = `
  id,
  description,
  DATE_FORMAT(starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at,
  DATE_FORMAT(ends_at, '%Y-%m-%d %H:%i:%s') AS ends_at,
  notes,
  central_message,
  ura_message,
  send_sms,
  is_active,
  severity,
  status,
  created_by,
  DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
  DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
`;

@Injectable()
export class NetworkMaintenancesService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async findAll(slug: string) {
    const rows = await this.dataSource.query(
      `SELECT ${SELECT_ROW} FROM \`${this.schema(slug)}\`.\`network_maintenances\`
       WHERE deleted_at IS NULL
       ORDER BY starts_at DESC, id DESC`,
    );
    return this.attachTargets(slug, rows);
  }

  async addressCatalog(slug: string) {
    const schema = this.schema(slug);
    const rows = await this.dataSource.query(
      `SELECT city, neighborhood, street FROM (
         SELECT
           UPPER(TRIM(address_city)) AS city,
           UPPER(TRIM(address_neighborhood)) AS neighborhood,
           UPPER(TRIM(address_street)) AS street
         FROM \`${schema}\`.\`clients\`
         UNION
         SELECT
           UPPER(TRIM(install_address_city)) AS city,
           UPPER(TRIM(install_address_neighborhood)) AS neighborhood,
           UPPER(TRIM(install_address_street)) AS street
         FROM \`${schema}\`.\`contracts\`
         WHERE deleted_at IS NULL
           AND COALESCE(install_address_same_as_client, 1) = 0
       ) places
       WHERE COALESCE(city, '') <> ''
          OR COALESCE(neighborhood, '') <> ''
          OR COALESCE(street, '') <> ''
       ORDER BY city, neighborhood, street`,
    );
    return rows.map((row: { city: string | null; neighborhood: string | null; street: string | null }) => ({
      city: row.city || '',
      neighborhood: row.neighborhood || '',
      street: row.street || '',
    }));
  }

  async findOne(slug: string, id: number) {
    const [row] = await this.dataSource.query(
      `SELECT ${SELECT_ROW} FROM \`${this.schema(slug)}\`.\`network_maintenances\`
       WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    if (!row) throw new NotFoundException('Manutencao nao encontrada');
    const [item] = await this.attachTargets(slug, [row]);
    item.affected_contracts = await this.countAffected(slug, item);
    return item;
  }

  async createPublic(slug: string, dto: SaveNetworkMaintenanceDto) {
    const created = await this.create(slug, dto);
    return this.publicView(created);
  }

  async resolve(slug: string, id: number) {
    await this.findOne(slug, id);
    await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.\`network_maintenances\`
       SET status = 4, is_active = 0
       WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    const closed = await this.findOne(slug, id);
    if (Number(closed.status) !== 4 || closed.is_active !== false) {
      throw new BadRequestException('Manutencao nao foi encerrada');
    }
    return closed;
  }

  async closePublic(slug: string, id: number) {
    const closed = await this.resolve(slug, id);
    return { ...this.publicView(closed), is_active: false };
  }

  async create(slug: string, dto: SaveNetworkMaintenanceDto, userId?: number) {
    if (!dto.description || !dto.startsAt || !dto.endsAt) {
      throw new BadRequestException('Descricao, data inicial e data final sao obrigatorias');
    }
    const startsAt = this.parseDateTime(dto.startsAt, 'Data inicial');
    const endsAt = this.parseDateTime(dto.endsAt, 'Data final');
    this.assertWindow(startsAt, endsAt);
    const targets = await this.checkedTargets(slug, dto);
    const schema = this.schema(slug);
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`network_maintenances\`
        (description, starts_at, ends_at, notes, central_message, ura_message, send_sms, is_active, severity, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dto.description.trim().toLocaleUpperCase('pt-BR'),
        startsAt,
        endsAt,
        this.humanText(dto.notes),
        this.emptyToNull(dto.centralText),
        this.emptyToNull(dto.uraText),
        dto.sendSms ? 1 : 0,
        dto.isActive === false ? 0 : 1,
        dto.severity ?? 0,
        dto.status ?? 0,
        userId ?? null,
      ],
    );
    await this.replaceTargets(slug, Number(result.insertId), targets);
    return this.findOne(slug, Number(result.insertId));
  }

  async update(slug: string, id: number, dto: SaveNetworkMaintenanceDto) {
    const current = await this.findOne(slug, id);
    const startsAt = dto.startsAt ? this.parseDateTime(dto.startsAt, 'Data inicial') : current.starts_at;
    const endsAt = dto.endsAt ? this.parseDateTime(dto.endsAt, 'Data final') : current.ends_at;
    this.assertWindow(startsAt, endsAt);
    const schema = this.schema(slug);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`network_maintenances\` SET
        description = ?,
        starts_at = ?,
        ends_at = ?,
        notes = ?,
        central_message = ?,
        ura_message = ?,
        send_sms = ?,
        is_active = ?,
        severity = ?,
        status = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [
        (dto.description ?? current.description).trim().toLocaleUpperCase('pt-BR'),
        startsAt,
        endsAt,
        dto.notes !== undefined ? this.humanText(dto.notes) : current.notes,
        dto.centralText !== undefined ? this.emptyToNull(dto.centralText) : current.central_message,
        dto.uraText !== undefined ? this.emptyToNull(dto.uraText) : current.ura_message,
        dto.sendSms !== undefined ? (dto.sendSms ? 1 : 0) : current.send_sms,
        dto.isActive !== undefined ? (dto.isActive ? 1 : 0) : current.is_active,
        dto.severity ?? current.severity,
        dto.status ?? current.status,
        id,
      ],
    );
    if (this.targetsSent(dto)) {
      const targets = await this.checkedTargets(slug, {
        popIds: dto.popIds ?? current.pop_ids,
        nasIds: dto.nasIds ?? current.nas_ids,
        oltIds: dto.oltIds ?? current.olt_ids,
        cities: dto.cities ?? current.cities,
        neighborhoods: dto.neighborhoods ?? current.neighborhoods,
        streets: dto.streets ?? current.streets,
      });
      await this.replaceTargets(slug, id, targets);
    }
    return this.findOne(slug, id);
  }

  async remove(slug: string, id: number) {
    await this.findOne(slug, id);
    await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.\`network_maintenances\`
       SET deleted_at = NOW(), is_active = 0
       WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    return { ok: true };
  }

  async listPublic(slug: string) {
    const rows = await this.activeRows(slug);
    return rows.map((row) => this.publicView(row));
  }

  async forContract(slug: string, contractId: number) {
    const contract = await this.contractScope(slug, contractId);
    if (!contract) throw new NotFoundException('Contrato nao encontrado');
    const rows = await this.activeRows(slug);
    const messages = rows
      .filter((row) => this.matches(row, contract))
      .map((row) => this.publicView(row));
    return { found: messages.length > 0, messages };
  }

  async forClient(slug: string, clientId: number) {
    const address = this.addressSql();
    const contracts = await this.dataSource.query(
      `SELECT c.id, c.pop_id, c.nas_id,
              ${address.city} AS city,
              ${address.neighborhood} AS neighborhood,
              ${address.street} AS street
       FROM \`${this.schema(slug)}\`.\`contracts\` c
       LEFT JOIN \`${this.schema(slug)}\`.\`clients\` cl ON cl.id = c.client_id
       WHERE c.client_id = ? AND c.deleted_at IS NULL`,
      [clientId],
    );
    if (!contracts.length) return [];
    const scopes = await Promise.all(
      contracts.map((row: { id: number; pop_id: number | null; nas_id: number | null }) =>
        this.scopeFromContract(slug, row),
      ),
    );
    const rows = await this.activeRows(slug);
    return rows
      .filter((row) => scopes.some((scope) => this.matches(row, scope)))
      .map((row) => ({
        id: Number(row.id),
        description: row.description,
        central_message: row.central_message || row.description,
        starts_at: row.starts_at,
        ends_at: row.ends_at,
        severity: Number(row.severity),
        status: Number(row.status),
      }));
  }

  private async activeRows(slug: string) {
    const rows = await this.dataSource.query(
      `SELECT ${SELECT_ROW} FROM \`${this.schema(slug)}\`.\`network_maintenances\`
       WHERE deleted_at IS NULL
         AND is_active = 1
         AND status <> 4
         AND starts_at <= NOW()
         AND ends_at >= NOW()
       ORDER BY severity DESC, starts_at ASC, id ASC`,
    );
    return this.attachTargets(slug, rows);
  }

  private publicView(row: Record<string, any>) {
    return {
      id: Number(row.id),
      description: row.description,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      central_message: row.central_message || null,
      ura_message: row.ura_message || null,
      severity: Number(row.severity),
      status: Number(row.status),
      pop_ids: row.pop_ids,
      nas_ids: row.nas_ids,
      olt_ids: row.olt_ids,
      cities: row.cities || [],
      neighborhoods: row.neighborhoods || [],
      streets: row.streets || [],
    };
  }

  private async contractScope(slug: string, contractId: number) {
    const address = this.addressSql();
    const [row] = await this.dataSource.query(
      `SELECT c.id, c.pop_id, c.nas_id,
              ${address.city} AS city,
              ${address.neighborhood} AS neighborhood,
              ${address.street} AS street
       FROM \`${this.schema(slug)}\`.\`contracts\` c
       LEFT JOIN \`${this.schema(slug)}\`.\`clients\` cl ON cl.id = c.client_id
       WHERE c.id = ? AND c.deleted_at IS NULL`,
      [contractId],
    );
    if (!row) return null;
    return this.scopeFromContract(slug, row);
  }

  private async scopeFromContract(
    slug: string,
    row: {
      id: number;
      pop_id: number | null;
      nas_id: number | null;
      city?: string | null;
      neighborhood?: string | null;
      street?: string | null;
    },
  ): Promise<ContractScope> {
    return {
      popId: row.pop_id ? Number(row.pop_id) : null,
      nasId: row.nas_id ? Number(row.nas_id) : null,
      oltIds: await this.contractOltIds(slug, Number(row.id)),
      city: row.city || null,
      neighborhood: row.neighborhood || null,
      street: row.street || null,
    };
  }

  private async contractOltIds(slug: string, contractId: number) {
    const schema = this.schema(slug);
    const ids = new Set<number>();
    const queries = [
      `SELECT DISTINCT olt_id FROM \`${schema}\`.\`contract_onus\` WHERE contract_id = ?`,
      `SELECT DISTINCT olt_id FROM \`${schema}\`.\`authorized_onus\` WHERE contract_id = ? AND status = 'active'`,
    ];
    for (const sql of queries) {
      try {
        const rows = await this.dataSource.query(sql, [contractId]);
        for (const row of rows) {
          if (row.olt_id) ids.add(Number(row.olt_id));
        }
      } catch {
        // tabela ainda nao existe neste provedor
      }
    }
    return [...ids];
  }

  private matches(row: {
    pop_ids: number[];
    nas_ids: number[];
    olt_ids: number[];
    cities?: string[];
    neighborhoods?: string[];
    streets?: string[];
  }, contract: ContractScope) {
    const networkOpen = !row.pop_ids.length && !row.nas_ids.length && !row.olt_ids.length;
    const networkHit = networkOpen
      || Boolean(contract.popId && row.pop_ids.includes(contract.popId))
      || Boolean(contract.nasId && row.nas_ids.includes(contract.nasId))
      || contract.oltIds.some((id) => row.olt_ids.includes(id));
    if (!networkHit) return false;
    const cities = row.cities || [];
    const neighborhoods = row.neighborhoods || [];
    const streets = row.streets || [];
    if (cities.length && !cities.includes(contract.city || '')) return false;
    if (neighborhoods.length && !neighborhoods.includes(contract.neighborhood || '')) return false;
    if (streets.length && !streets.includes(contract.street || '')) return false;
    return true;
  }

  private async countAffected(slug: string, row: {
    pop_ids: number[];
    nas_ids: number[];
    olt_ids: number[];
    cities?: string[];
    neighborhoods?: string[];
    streets?: string[];
  }) {
    try {
      return await this.countAffectedQuery(slug, row);
    } catch {
      return 0;
    }
  }

  private async countAffectedQuery(slug: string, row: {
    pop_ids: number[];
    nas_ids: number[];
    olt_ids: number[];
    cities?: string[];
    neighborhoods?: string[];
    streets?: string[];
  }) {
    const schema = this.schema(slug);
    const address = this.addressSql();
    const parts: string[] = [];
    const params: Array<number | string> = [];
    if (row.pop_ids.length) {
      parts.push(`c.pop_id IN (${row.pop_ids.map(() => '?').join(',')})`);
      params.push(...row.pop_ids);
    }
    if (row.nas_ids.length) {
      parts.push(`c.nas_id IN (${row.nas_ids.map(() => '?').join(',')})`);
      params.push(...row.nas_ids);
    }
    if (row.olt_ids.length) {
      const marks = row.olt_ids.map(() => '?').join(',');
      parts.push(`c.id IN (SELECT contract_id FROM \`${schema}\`.\`contract_onus\` WHERE olt_id IN (${marks}))`);
      parts.push(
        `c.id IN (SELECT contract_id FROM \`${schema}\`.\`authorized_onus\` WHERE status = 'active' AND olt_id IN (${marks}))`,
      );
      params.push(...row.olt_ids, ...row.olt_ids);
    }
    const where = ['c.deleted_at IS NULL'];
    if (parts.length) where.push(`(${parts.join(' OR ')})`);
    for (const [expr, values] of [
      [address.city, row.cities || []],
      [address.neighborhood, row.neighborhoods || []],
      [address.street, row.streets || []],
    ] as Array<[string, string[]]>) {
      if (!values.length) continue;
      where.push(`${expr} IN (${values.map(() => '?').join(',')})`);
      params.push(...values);
    }
    const [count] = await this.dataSource.query(
      `SELECT COUNT(*) AS total
       FROM \`${schema}\`.\`contracts\` c
       LEFT JOIN \`${schema}\`.\`clients\` cl ON cl.id = c.client_id
       WHERE ${where.join(' AND ')}`,
      params,
    );
    return Number(count?.total || 0);
  }

  private async attachTargets(slug: string, rows: Record<string, any>[]): Promise<any[]> {
    const ids = rows.map((row) => Number(row.id)).filter((id) => id > 0);
    const grouped = new Map<number, Targets>();
    for (const id of ids) grouped.set(id, { ...EMPTY_TARGETS, popIds: [], nasIds: [], oltIds: [], cities: [], neighborhoods: [], streets: [] });
    if (ids.length) {
      const schema = this.schema(slug);
      const marks = ids.map(() => '?').join(',');
      const [pops, nas, olts, cities, neighborhoods, streets] = await Promise.all([
        this.dataSource.query(
          `SELECT maintenance_id, pop_id FROM \`${schema}\`.\`network_maintenance_pops\` WHERE maintenance_id IN (${marks})`,
          ids,
        ),
        this.dataSource.query(
          `SELECT maintenance_id, nas_id FROM \`${schema}\`.\`network_maintenance_nas\` WHERE maintenance_id IN (${marks})`,
          ids,
        ),
        this.dataSource.query(
          `SELECT maintenance_id, olt_id FROM \`${schema}\`.\`network_maintenance_olts\` WHERE maintenance_id IN (${marks})`,
          ids,
        ),
        this.dataSource.query(
          `SELECT maintenance_id, city FROM \`${schema}\`.\`network_maintenance_cities\` WHERE maintenance_id IN (${marks})`,
          ids,
        ),
        this.dataSource.query(
          `SELECT maintenance_id, neighborhood FROM \`${schema}\`.\`network_maintenance_neighborhoods\` WHERE maintenance_id IN (${marks})`,
          ids,
        ),
        this.dataSource.query(
          `SELECT maintenance_id, street FROM \`${schema}\`.\`network_maintenance_streets\` WHERE maintenance_id IN (${marks})`,
          ids,
        ),
      ]);
      for (const row of pops) grouped.get(Number(row.maintenance_id))?.popIds.push(Number(row.pop_id));
      for (const row of nas) grouped.get(Number(row.maintenance_id))?.nasIds.push(Number(row.nas_id));
      for (const row of olts) grouped.get(Number(row.maintenance_id))?.oltIds.push(Number(row.olt_id));
      for (const row of cities) grouped.get(Number(row.maintenance_id))?.cities.push(String(row.city));
      for (const row of neighborhoods) grouped.get(Number(row.maintenance_id))?.neighborhoods.push(String(row.neighborhood));
      for (const row of streets) grouped.get(Number(row.maintenance_id))?.streets.push(String(row.street));
    }
    return rows.map((row) => {
      const targets = grouped.get(Number(row.id)) || {
        popIds: [],
        nasIds: [],
        oltIds: [],
        cities: [],
        neighborhoods: [],
        streets: [],
      };
      return {
        ...row,
        id: Number(row.id),
        severity: Number(row.severity),
        status: Number(row.status),
        send_sms: Number(row.send_sms) === 1,
        is_active: Number(row.is_active) === 1,
        pop_ids: targets.popIds,
        nas_ids: targets.nasIds,
        olt_ids: targets.oltIds,
        cities: targets.cities,
        neighborhoods: targets.neighborhoods,
        streets: targets.streets,
      };
    });
  }

  private async checkedTargets(slug: string, dto: {
    popIds?: number[];
    nasIds?: number[];
    oltIds?: number[];
    cities?: string[];
    neighborhoods?: string[];
    streets?: string[];
  }): Promise<Targets> {
    return {
      popIds: await this.existingIds(slug, 'pops', dto.popIds || [], 'POP'),
      nasIds: await this.existingIds(slug, 'nas', dto.nasIds || [], 'NAS'),
      oltIds: await this.existingIds(slug, 'olts', dto.oltIds || [], 'OLT'),
      cities: this.placeList(dto.cities, 100),
      neighborhoods: this.placeList(dto.neighborhoods, 100),
      streets: this.placeList(dto.streets, 200),
    };
  }

  private async existingIds(slug: string, table: string, ids: number[], label: string) {
    const unique = [...new Set(ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
    if (!unique.length) return [];
    const marks = unique.map(() => '?').join(',');
    const rows = await this.dataSource.query(
      `SELECT id FROM \`${this.schema(slug)}\`.\`${table}\` WHERE id IN (${marks})`,
      unique,
    );
    if (rows.length !== unique.length) {
      throw new BadRequestException(`${label} informado nao existe`);
    }
    return unique;
  }

  private async replaceTargets(slug: string, id: number, targets: Targets) {
    const schema = this.schema(slug);
    await this.dataSource.query(`DELETE FROM \`${schema}\`.\`network_maintenance_pops\` WHERE maintenance_id = ?`, [id]);
    await this.dataSource.query(`DELETE FROM \`${schema}\`.\`network_maintenance_nas\` WHERE maintenance_id = ?`, [id]);
    await this.dataSource.query(`DELETE FROM \`${schema}\`.\`network_maintenance_olts\` WHERE maintenance_id = ?`, [id]);
    for (const popId of targets.popIds) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`network_maintenance_pops\` (maintenance_id, pop_id) VALUES (?, ?)`,
        [id, popId],
      );
    }
    for (const nasId of targets.nasIds) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`network_maintenance_nas\` (maintenance_id, nas_id) VALUES (?, ?)`,
        [id, nasId],
      );
    }
    for (const oltId of targets.oltIds) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`network_maintenance_olts\` (maintenance_id, olt_id) VALUES (?, ?)`,
        [id, oltId],
      );
    }
    await this.dataSource.query(`DELETE FROM \`${schema}\`.\`network_maintenance_cities\` WHERE maintenance_id = ?`, [id]);
    await this.dataSource.query(`DELETE FROM \`${schema}\`.\`network_maintenance_neighborhoods\` WHERE maintenance_id = ?`, [id]);
    await this.dataSource.query(`DELETE FROM \`${schema}\`.\`network_maintenance_streets\` WHERE maintenance_id = ?`, [id]);
    for (const city of targets.cities) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`network_maintenance_cities\` (maintenance_id, city) VALUES (?, ?)`,
        [id, city],
      );
    }
    for (const neighborhood of targets.neighborhoods) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`network_maintenance_neighborhoods\` (maintenance_id, neighborhood) VALUES (?, ?)`,
        [id, neighborhood],
      );
    }
    for (const street of targets.streets) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`network_maintenance_streets\` (maintenance_id, street) VALUES (?, ?)`,
        [id, street],
      );
    }
  }

  private targetsSent(dto: SaveNetworkMaintenanceDto) {
    return Boolean(
      dto.popIds || dto.nasIds || dto.oltIds || dto.cities || dto.neighborhoods || dto.streets,
    );
  }

  private placeList(values: string[] | undefined, max: number) {
    const seen = new Set<string>();
    for (const value of values || []) {
      const text = String(value ?? '').trim().toLocaleUpperCase('pt-BR');
      if (!text) continue;
      if (text.length > max) throw new BadRequestException('Endereco informado excede o tamanho permitido');
      seen.add(text);
    }
    return [...seen];
  }

  private addressSql() {
    const field = (installColumn: string, clientColumn: string) =>
      `CASE
         WHEN COALESCE(c.install_address_same_as_client, 1) = 0
              AND NULLIF(TRIM(c.\`${installColumn}\`), '') IS NOT NULL
           THEN UPPER(TRIM(c.\`${installColumn}\`))
         ELSE UPPER(TRIM(cl.\`${clientColumn}\`))
       END`;
    return {
      city: field('install_address_city', 'address_city'),
      neighborhood: field('install_address_neighborhood', 'address_neighborhood'),
      street: field('install_address_street', 'address_street'),
    };
  }

  private parseDateTime(value: string, label: string) {
    const normalized = value.trim().replace('T', ' ');
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(normalized)) {
      throw new BadRequestException(`${label} invalida`);
    }
    return normalized.length === 16 ? `${normalized}:00` : normalized;
  }

  private assertWindow(startsAt: string, endsAt: string) {
    if (endsAt <= startsAt) {
      throw new BadRequestException('A data final precisa ser depois da data inicial');
    }
  }

  private emptyToNull(value?: string | null) {
    const text = String(value ?? '').trim();
    return text ? text : null;
  }

  private humanText(value?: string | null) {
    const text = this.emptyToNull(value);
    return text ? text.toLocaleUpperCase('pt-BR') : null;
  }
}
