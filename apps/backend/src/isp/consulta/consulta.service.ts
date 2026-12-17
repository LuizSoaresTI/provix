import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PppoeService } from '../pppoe/pppoe.service';
import { RADIUS_ACCT_NOT_STALE_SQL } from '../radius/huawei-vsa.util';
import { renderConsultaPdf } from './consulta-pdf';
import {
  ConsultaClientRow,
  ConsultaContract,
  ConsultaNasOption,
  ConsultaOltPorta,
  ConsultaQuery,
  ConsultaResult,
} from './consulta.types';

const PERSON_TYPES = new Set(['pf', 'pj', 'uso_proprio']);
const CONTRACT_STATUSES = new Set(['inactive', 'active', 'suspended', 'cancelled']);
const CONTRACT_TYPES = new Set(['residencial', 'residencial_comodato', 'empresarial']);
const CONNECTIONS = new Set(['offline', 'online', 'online_ipv6']);
const SERVICE_TYPES = new Set(['internet']);

const STATUS_LABEL: Record<string, string> = {
  inactive: 'Inativo',
  active: 'Ativo',
  suspended: 'Suspenso',
  cancelled: 'Cancelado',
};

const CONNECTION_LABEL: Record<string, string> = {
  offline: 'Offline',
  online: 'Online',
  online_ipv6: 'Online com IPv6',
};

const GATEWAY_LABEL: Record<string, string> = {
  efi: 'Efi',
  asaas: 'Asaas',
  sicoob: 'Sicoob',
  internal: 'Cobranca Interna',
  lytex: 'Lytex',
  sicredi: 'Sicredi',
};

type ParsedFilters = {
  name?: string;
  cpfDigits?: string;
  personType?: string;
  contactDigits?: string;
  contactText?: string;
  address?: string;
  neighborhood?: string;
  city?: string;
  complement?: string;
  connection?: string;
  statuses?: string[];
  serviceType?: string;
  planId?: number;
  popId?: number;
  nasId?: number;
  oltId?: number;
  oltSlot?: number;
  oltPon?: number;
  paymentAccountId?: number;
  contractType?: string;
  unified?: 'sim' | 'nao';
  createdFrom?: string;
  createdTo?: string;
};

@Injectable()
export class ConsultaService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private readonly pppoeService: PppoeService,
  ) {}

  async search(slug: string, query: ConsultaQuery): Promise<ConsultaResult> {
    const schema = this.schema(slug);
    const filters = this.parseFilters(query);
    if (filters.connection) {
      await this.pppoeService.refreshMikrotikPresence(slug, {
        nasId: filters.nasId,
        popId: filters.popId,
      });
    }
    const rows = await this.fetchContracts(schema, slug, filters);
    return this.groupRows(rows);
  }

  async pdf(slug: string, query: ConsultaQuery): Promise<Buffer> {
    const result = await this.search(slug, query);
    return renderConsultaPdf(result);
  }

  async listNas(slug: string): Promise<ConsultaNasOption[]> {
    const schema = this.schema(slug);
    const rows = await this.dataSource.query(
      `
      SELECT n.id, n.name, n.pop_id,
             (
               SELECT GROUP_CONCAT(np.pop_id ORDER BY np.pop_id)
               FROM \`${schema}\`.\`nas_pops\` np
               WHERE np.nas_id = n.id
             ) AS pop_ids
      FROM \`${schema}\`.\`nas\` n
      WHERE n.is_active = 1
      ORDER BY n.name ASC
    `,
    );
    return rows.map((row: { id: number; name: string; pop_id: number | null; pop_ids: string | null }) => {
      const linked = String(row.pop_ids || '')
        .split(',')
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0);
      const legacy = Number(row.pop_id);
      const popIds = linked.length ? linked : Number.isInteger(legacy) && legacy > 0 ? [legacy] : [];
      return { id: Number(row.id), name: String(row.name || ''), pop_ids: popIds };
    });
  }

  async listOltPortas(slug: string, oltId: number): Promise<ConsultaOltPorta[]> {
    if (!Number.isInteger(oltId) || oltId <= 0) {
      throw new BadRequestException('OLT invalida');
    }
    const schema = this.schema(slug);
    const rows = await this.dataSource.query(
      `
      SELECT DISTINCT ao.slot, ao.port
      FROM \`${schema}\`.\`authorized_onus\` ao
      WHERE ao.status = 'active'
        AND ao.olt_id = ?
        AND ao.slot IS NOT NULL
        AND ao.port IS NOT NULL
      ORDER BY ao.slot ASC, ao.port ASC
    `,
      [oltId],
    );
    return rows.map((row: { slot: number; port: number }) => ({
      slot: Number(row.slot),
      pon: Number(row.port),
    }));
  }

  private schema(slug: string): string {
    if (!/^[a-z0-9_-]+$/i.test(slug)) {
      throw new BadRequestException('Provedor invalido');
    }
    return `provix_isp_${slug}`;
  }

  private parseFilters(query: ConsultaQuery): ParsedFilters {
    const filters: ParsedFilters = {};
    const name = cleanText(query.name);
    if (name) filters.name = name.toUpperCase();

    const cpfDigits = digits(query.cpf_cnpj);
    if (cpfDigits) filters.cpfDigits = cpfDigits;

    const personType = cleanText(query.person_type).toLowerCase();
    if (personType) {
      if (!PERSON_TYPES.has(personType)) throw new BadRequestException('Tipo de pessoa invalido');
      filters.personType = personType;
    }

    const contact = cleanText(query.contact);
    if (contact) {
      const contactDigits = digits(contact);
      if (contactDigits) filters.contactDigits = contactDigits;
      else filters.contactText = contact.toUpperCase();
    }

    const address = cleanText(query.address);
    if (address) filters.address = address.toUpperCase();
    const neighborhood = cleanText(query.neighborhood);
    if (neighborhood) filters.neighborhood = neighborhood.toUpperCase();
    const city = cleanText(query.city);
    if (city) filters.city = city.toUpperCase();
    const complement = cleanText(query.complement);
    if (complement) filters.complement = complement.toUpperCase();

    const connection = cleanText(query.connection).toLowerCase();
    if (connection) {
      if (!CONNECTIONS.has(connection)) throw new BadRequestException('Status de conexao invalido');
      filters.connection = connection;
    }

    const statuses = cleanText(query.status)
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    if (statuses.length) {
      if (statuses.some((item) => !CONTRACT_STATUSES.has(item))) {
        throw new BadRequestException('Status de contrato invalido');
      }
      filters.statuses = [...new Set(statuses)];
    }

    const serviceType = cleanText(query.service_type).toLowerCase();
    if (serviceType) {
      if (!SERVICE_TYPES.has(serviceType)) throw new BadRequestException('Tipo de servico invalido');
      filters.serviceType = serviceType;
    }

    const planId = positiveInt(query.plan_id, 'Plano invalido');
    if (planId) filters.planId = planId;
    const popId = positiveInt(query.pop_id, 'POP invalido');
    if (popId) filters.popId = popId;
    const nasId = positiveInt(query.nas_id, 'NAS invalido');
    if (nasId) filters.nasId = nasId;
    const oltId = positiveInt(query.olt_id, 'OLT invalida');
    if (oltId) filters.oltId = oltId;
    if (filters.oltId) {
      const slot = nonNegativeInt(query.olt_slot, 'Slot invalido');
      const pon = nonNegativeInt(query.olt_pon, 'PON invalida');
      if (slot != null) filters.oltSlot = slot;
      if (pon != null) filters.oltPon = pon;
    }
    const paymentAccountId = positiveInt(query.payment_account_id, 'Portador invalido');
    if (paymentAccountId) filters.paymentAccountId = paymentAccountId;

    const contractType = cleanText(query.contract_type).toLowerCase();
    if (contractType) {
      if (!CONTRACT_TYPES.has(contractType)) throw new BadRequestException('Tipo de contrato invalido');
      filters.contractType = contractType;
    }

    const unified = cleanText(query.unified).toLowerCase();
    if (unified) {
      if (unified !== 'sim' && unified !== 'nao') {
        throw new BadRequestException('Cobranca unificada invalida');
      }
      filters.unified = unified;
    }

    const createdFrom = dateOrEmpty(query.created_from, 'Data inicial invalida');
    const createdTo = dateOrEmpty(query.created_to, 'Data final invalida');
    if (createdFrom && createdTo && createdFrom > createdTo) {
      throw new BadRequestException('A data inicial nao pode ser maior que a data final');
    }
    if (createdFrom) filters.createdFrom = createdFrom;
    if (createdTo) filters.createdTo = createdTo;

    if (!this.hasAnyFilter(filters)) {
      throw new BadRequestException('Informe pelo menos um filtro');
    }
    return filters;
  }

  private hasAnyFilter(filters: ParsedFilters): boolean {
    return Object.values(filters).some((value) => {
      if (Array.isArray(value)) return value.length > 0;
      return value != null && value !== '';
    });
  }

  private async fetchContracts(schema: string, slug: string, filters: ParsedFilters) {
    const where: string[] = ['ct.deleted_at IS NULL'];
    const params: unknown[] = [];
    const onu = this.onuJoin(schema, filters);

    if (filters.name) {
      where.push(`UPPER(TRIM(cl.name)) LIKE ? ESCAPE '\\\\'`);
      params.push(likePrefix(filters.name));
    }
    if (filters.cpfDigits) {
      where.push(`${digitsSql('cl.cpf_cnpj')} LIKE ? ESCAPE '\\\\'`);
      params.push(likeContains(filters.cpfDigits));
    }
    if (filters.personType) {
      where.push('cl.person_type = ?');
      params.push(filters.personType);
    }
    if (filters.contactDigits) {
      where.push(`(${digitsSql('cl.phone')} LIKE ? ESCAPE '\\\\' OR ${digitsSql('cl.whatsapp')} LIKE ? ESCAPE '\\\\')`);
      const pattern = likeContains(filters.contactDigits);
      params.push(pattern, pattern);
    }
    if (filters.contactText) {
      where.push(`(UPPER(IFNULL(cl.phone, '')) LIKE ? ESCAPE '\\\\' OR UPPER(IFNULL(cl.whatsapp, '')) LIKE ? ESCAPE '\\\\')`);
      const pattern = likeContains(filters.contactText);
      params.push(pattern, pattern);
    }
    this.likeColumn(where, params, 'cl.address_street', filters.address);
    this.likeColumn(where, params, 'cl.address_neighborhood', filters.neighborhood);
    this.likeColumn(where, params, 'cl.address_city', filters.city);
    this.likeColumn(where, params, 'cl.address_complement', filters.complement);

    if (filters.statuses?.length) {
      where.push(`ct.status IN (${filters.statuses.map(() => '?').join(', ')})`);
      params.push(...filters.statuses);
    }
    if (filters.planId) {
      where.push('ct.service_plan_id = ?');
      params.push(filters.planId);
    }
    if (filters.popId) {
      where.push('ct.pop_id = ?');
      params.push(filters.popId);
    }
    if (filters.nasId) {
      where.push('ct.nas_id = ?');
      params.push(filters.nasId);
    }
    if (filters.paymentAccountId) {
      where.push('ct.payment_account_id = ?');
      params.push(filters.paymentAccountId);
    }
    if (filters.contractType) {
      where.push('ct.type = ?');
      params.push(filters.contractType);
    }
    if (filters.unified === 'sim') {
      where.push(`(ct.unified_billing_parent_id IS NOT NULL OR ${this.childExists(schema)})`);
    }
    if (filters.unified === 'nao') {
      where.push(`(ct.unified_billing_parent_id IS NULL AND NOT ${this.childExists(schema)})`);
    }
    if (filters.createdFrom) {
      where.push('ct.created_at >= ?');
      params.push(`${filters.createdFrom} 00:00:00`);
    }
    if (filters.createdTo) {
      where.push('ct.created_at < DATE_ADD(?, INTERVAL 1 DAY)');
      params.push(`${filters.createdTo} 00:00:00`);
    }
    if (filters.oltId || filters.oltSlot != null || filters.oltPon != null) {
      where.push('onu.contract_id IS NOT NULL');
    }
    if (filters.connection) {
      where.push(`${this.connectionSql()} = ?`);
      params.push(filters.connection);
    }

    const sql = `
      SELECT
        cl.id AS client_id,
        cl.name AS client_name,
        cl.cpf_cnpj,
        cl.phone,
        cl.whatsapp,
        cl.address_street,
        cl.address_number,
        cl.address_complement,
        cl.address_neighborhood,
        cl.address_city,
        ct.id AS contract_id,
        ct.status AS contract_status,
        DATE_FORMAT(ct.created_at, '%d/%m/%Y') AS created_at,
        sp.name AS plan_name,
        p.name AS pop_name,
        n.name AS nas_name,
        o.name AS olt_name,
        onu.slot AS olt_slot,
        onu.port AS olt_pon,
        COALESCE(
          NULLIF(TRIM(ga.apelido), ''),
          NULLIF(TRIM(ct.portador), ''),
          NULLIF(TRIM(ct.gateway), '')
        ) AS portador_name,
        ${this.connectionSql()} AS connection_status
      FROM \`${schema}\`.\`contracts\` ct
      INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
      LEFT JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${schema}\`.\`pops\` p ON p.id = ct.pop_id
      LEFT JOIN \`${schema}\`.\`nas\` n ON n.id = ct.nas_id
      ${onu.sql}
      LEFT JOIN \`${schema}\`.\`olts\` o ON o.id = onu.olt_id
      LEFT JOIN \`${schema}\`.\`gateway_configs\` ga ON ga.id = ct.payment_account_id
      LEFT JOIN (
        SELECT ps.contract_id, ps.id, ps.ipv6_prefix, ps.ipv6_pd
        FROM \`${schema}\`.\`pppoe_sessions\` ps
        INNER JOIN (
          SELECT contract_id, MAX(id) AS id
          FROM \`${schema}\`.\`pppoe_sessions\`
          WHERE disconnected_at IS NULL
          GROUP BY contract_id
        ) open_ps ON open_ps.id = ps.id
      ) ps_contract ON ps_contract.contract_id = ct.id
      LEFT JOIN (
        SELECT ps.nas_id,
               LOWER(TRIM(ps.pppoe_username)) AS login,
               ps.id,
               ps.ipv6_prefix,
               ps.ipv6_pd
        FROM \`${schema}\`.\`pppoe_sessions\` ps
        INNER JOIN (
          SELECT nas_id, LOWER(TRIM(pppoe_username)) AS login, MAX(id) AS id
          FROM \`${schema}\`.\`pppoe_sessions\`
          WHERE disconnected_at IS NULL
            AND TRIM(pppoe_username) <> ''
          GROUP BY nas_id, LOWER(TRIM(pppoe_username))
        ) open_login ON open_login.id = ps.id
      ) ps_login
        ON ps_login.nas_id = ct.nas_id
       AND ps_login.login = LOWER(TRIM(ct.pppoe_username))
       AND TRIM(ct.pppoe_username) <> ''
      LEFT JOIN (
        SELECT r.username,
          NULLIF(TRIM(r.framedipv6address), '') AS ipv6_address,
          NULLIF(TRIM(r.framedipv6prefix), '') AS ipv6_prefix,
          NULLIF(TRIM(r.delegatedipv6prefix), '') AS ipv6_pd
        FROM \`provix_radius\`.\`radacct\` r
        INNER JOIN (
          SELECT username, MAX(radacctid) AS radacctid
          FROM \`provix_radius\`.\`radacct\`
          WHERE provider_slug = ?
            AND acctstoptime IS NULL
            AND ${RADIUS_ACCT_NOT_STALE_SQL}
          GROUP BY username
        ) live ON live.radacctid = r.radacctid
      ) ra ON ${this.usernameEq('ra.username', 'TRIM(ct.pppoe_username)')}
      WHERE ${where.join('\n        AND ')}
      ORDER BY cl.name ASC, ct.id ASC
    `;

    return this.dataSource.query(sql, [...onu.params, slug, ...params]);
  }

  private onuJoin(schema: string, filters: ParsedFilters): { sql: string; params: number[] } {
    const onuWhere = ["status = 'active'"];
    const params: number[] = [];
    if (filters.oltId) {
      onuWhere.push('olt_id = ?');
      params.push(filters.oltId);
    }
    if (filters.oltSlot != null) {
      onuWhere.push('slot = ?');
      params.push(filters.oltSlot);
    }
    if (filters.oltPon != null) {
      onuWhere.push('port = ?');
      params.push(filters.oltPon);
    }
    return {
      params,
      sql: `
        LEFT JOIN (
          SELECT ao.contract_id, ao.olt_id, ao.slot, ao.port
          FROM \`${schema}\`.\`authorized_onus\` ao
          INNER JOIN (
            SELECT contract_id, MAX(id) AS id
            FROM \`${schema}\`.\`authorized_onus\`
            WHERE ${onuWhere.join(' AND ')}
            GROUP BY contract_id
          ) pick ON pick.id = ao.id
        ) onu ON onu.contract_id = ct.id
      `,
    };
  }

  private likeColumn(where: string[], params: unknown[], column: string, value?: string) {
    if (!value) return;
    where.push(`UPPER(IFNULL(${column}, '')) LIKE ? ESCAPE '\\\\'`);
    params.push(likeContains(value));
  }

  private childExists(schema: string): string {
    return `EXISTS (
      SELECT 1 FROM \`${schema}\`.\`contracts\` child
      WHERE child.unified_billing_parent_id = ct.id
        AND child.deleted_at IS NULL
    )`;
  }

  private usernameEq(left: string, right: string): string {
    return `${left} COLLATE utf8mb4_unicode_ci = ${right} COLLATE utf8mb4_unicode_ci`;
  }

  private liveSql(): string {
    return `(
      (n.type = 'radius_nas' AND ra.username IS NOT NULL)
      OR (IFNULL(n.type, '') <> 'radius_nas' AND (ps_contract.id IS NOT NULL OR ps_login.id IS NOT NULL))
    )`;
  }

  private ipv6Sql(): string {
    return `(
      ${this.liveSql()}
      AND (
        (n.type = 'radius_nas' AND (
          ra.ipv6_address IS NOT NULL
          OR ra.ipv6_prefix IS NOT NULL
          OR ra.ipv6_pd IS NOT NULL
        ))
        OR (IFNULL(n.type, '') <> 'radius_nas' AND (
          NULLIF(TRIM(ps_contract.ipv6_prefix), '') IS NOT NULL
          OR NULLIF(TRIM(ps_contract.ipv6_pd), '') IS NOT NULL
          OR NULLIF(TRIM(ps_login.ipv6_prefix), '') IS NOT NULL
          OR NULLIF(TRIM(ps_login.ipv6_pd), '') IS NOT NULL
        ))
      )
    )`;
  }

  private connectionSql(): string {
    return `CASE
      WHEN ${this.ipv6Sql()} THEN 'online_ipv6'
      WHEN ${this.liveSql()} THEN 'online'
      ELSE 'offline'
    END`;
  }

  private groupRows(rows: Array<Record<string, unknown>>): ConsultaResult {
    const grouped = new Map<number, ConsultaClientRow>();
    for (const row of rows) {
      const clientId = Number(row.client_id);
      let client = grouped.get(clientId);
      if (!client) {
        client = {
          client_id: clientId,
          name: textOrDash(row.client_name),
          cpf_cnpj: textOrDash(row.cpf_cnpj),
          contact: contactLabel(row.phone, row.whatsapp),
          address: addressLabel(row),
          city: textOrDash(row.address_city),
          contracts: [],
        };
        grouped.set(clientId, client);
      }
      const status = String(row.contract_status || '');
      const connection = String(row.connection_status || 'offline') as ConsultaContract['connection'];
      client.contracts.push({
        id: Number(row.contract_id),
        plan_name: textOrDash(row.plan_name),
        status,
        status_label: STATUS_LABEL[status] || status || '-',
        connection,
        connection_label: CONNECTION_LABEL[connection] || connection || '-',
        pop_name: textOrDash(row.pop_name),
        nas_name: textOrDash(row.nas_name),
        olt_name: textOrDash(row.olt_name),
        slot_pon: slotPon(row.olt_slot, row.olt_pon),
        portador: portadorLabel(row.portador_name),
        created_at: textOrDash(row.created_at),
      });
    }
    const result = [...grouped.values()];
    return {
      total_clients: result.length,
      total_contracts: rows.length,
      rows: result,
    };
  }
}

function cleanText(value?: string): string {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function digits(value?: string): string {
  return String(value || '').replace(/\D/g, '');
}

function likePrefix(value: string): string {
  return `${escapeLike(value)}%`;
}

function likeContains(value: string): string {
  return `%${escapeLike(value)}%`;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function digitsSql(column: string): string {
  return `REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(${column}, ''), '.', ''), '-', ''), '/', ''), '(', ''), ')', ''), ' ', ''), '+', '')`;
}

function positiveInt(value: string | undefined, message: string): number | undefined {
  const text = cleanText(value);
  if (!text) return undefined;
  const parsed = Number(text);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new BadRequestException(message);
  return parsed;
}

function nonNegativeInt(value: string | undefined, message: string): number | undefined {
  const text = cleanText(value);
  if (!text) return undefined;
  const parsed = Number(text);
  if (!Number.isInteger(parsed) || parsed < 0) throw new BadRequestException(message);
  return parsed;
}

function dateOrEmpty(value: string | undefined, message: string): string | undefined {
  const text = cleanText(value);
  if (!text) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new BadRequestException(message);
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new BadRequestException(message);
  }
  return text;
}

function textOrDash(value: unknown): string {
  const text = String(value ?? '').trim();
  return text || '-';
}

function addressLabel(row: Record<string, unknown>): string {
  const street = String(row.address_street ?? '').trim();
  const number = String(row.address_number ?? '').trim();
  const complement = String(row.address_complement ?? '').trim();
  const neighborhood = String(row.address_neighborhood ?? '').trim();
  const line = [street, number].filter(Boolean).join(', ');
  const parts = [line, complement, neighborhood].filter(Boolean);
  return parts.length ? parts.join(', ') : '-';
}

function contactLabel(phone: unknown, whatsapp: unknown): string {
  const primary = String(phone ?? '').trim();
  const secondary = String(whatsapp ?? '').trim();
  if (primary && secondary && primary !== secondary) return `${primary} / ${secondary}`;
  return primary || secondary || '-';
}

function slotPon(slot: unknown, pon: unknown): string {
  if (slot == null && pon == null) return '-';
  const slotText = slot == null || slot === '' ? '-' : String(slot);
  const ponText = pon == null || pon === '' ? '-' : String(pon);
  if (slotText === '-' && ponText === '-') return '-';
  return `${slotText}/${ponText}`;
}

function portadorLabel(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '-';
  return GATEWAY_LABEL[text.toLowerCase()] || text;
}
