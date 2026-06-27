import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  buildDiciScmCsvContent,
  diciScmRowKey,
  mapAddressZoneToDici,
  mapPersonTypeToDici,
  normalizeProviderCnpj,
  type DiciScmCsvRow,
} from './anatel-dici-csv.util';

const ACTIVE_CONTRACT_STATUSES = ['active', 'suspended'] as const;

const DICI_REQUIRED_CLIENT_FIELDS = ['address_zone', 'address_ibge_code', 'person_type'] as const;
const DICI_REQUIRED_CONTRACT_FIELDS = ['access_medium', 'access_technology'] as const;

type ContractRow = {
  contract_id: number;
  client_id: number;
  contract_status: string;
  pppoe_username: string | null;
  access_medium: string | null;
  access_technology: string | null;
  client_name: string;
  plan_name: string | null;
  person_type: string | null;
  address_zone: string | null;
  address_ibge_code: string | null;
  cpf_cnpj: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  download_mbps: number | null;
};

@Injectable()
export class AnatelDiciService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private collectMissingFields(row: ContractRow): string[] {
    const missing: string[] = [];
    if (!row.address_zone) missing.push('address_zone');
    if (!row.address_ibge_code) missing.push('address_ibge_code');
    if (!row.person_type) missing.push('person_type');
    if (!row.access_medium) missing.push('access_medium');
    if (!row.access_technology) missing.push('access_technology');
    return missing;
  }

  private async getProviderCnpj(slug: string): Promise<string> {
    const [provider] = await this.dataSource.query(
      `SELECT cnpj FROM provix_core.providers WHERE slug = ? LIMIT 1`,
      [slug],
    );
    const cnpj = normalizeProviderCnpj(provider?.cnpj);
    if (!cnpj) {
      throw new BadRequestException(
        'CNPJ do provedor nao cadastrado ou invalido. Atualize em Super Admin / Dados da Empresa antes de gerar o arquivo.',
      );
    }
    return cnpj;
  }

  private async fetchEligibleContracts(slug: string): Promise<ContractRow[]> {
    const schema = this.schema(slug);
    const statusPlaceholders = ACTIVE_CONTRACT_STATUSES.map(() => '?').join(', ');

    return this.dataSource.query(
      `
      SELECT
        ct.id AS contract_id,
        ct.client_id,
        ct.status AS contract_status,
        ct.pppoe_username,
        ct.access_medium,
        ct.access_technology,
        cl.name AS client_name,
        cl.person_type,
        cl.address_zone,
        cl.address_ibge_code,
        cl.cpf_cnpj,
        cl.address_city,
        cl.address_state,
        cl.address_zip,
        sp.name AS plan_name,
        sp.download_mbps
      FROM \`${schema}\`.\`contracts\` ct
      INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
      LEFT JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
      WHERE ct.status IN (${statusPlaceholders})
      ORDER BY cl.name ASC, ct.id ASC
    `,
      [...ACTIVE_CONTRACT_STATUSES],
    );
  }

  async getPendencias(slug: string) {
    const contracts = await this.fetchEligibleContracts(slug);

    const clientsMap = new Map<number, ContractRow & { missing_fields: string[] }>();
    const contractsPending: Array<Record<string, unknown>> = [];

    for (const row of contracts) {
      const missing = this.collectMissingFields(row);
      if (missing.length === 0) continue;

      const clientMissing = missing.filter((f) =>
        (DICI_REQUIRED_CLIENT_FIELDS as readonly string[]).includes(f),
      );
      if (clientMissing.length > 0) {
        const existing = clientsMap.get(row.client_id);
        const mergedFields = new Set([...(existing?.missing_fields || []), ...clientMissing]);
        clientsMap.set(row.client_id, {
          ...row,
          missing_fields: [...mergedFields],
        });
      }

      const contractMissing = missing.filter((f) =>
        (DICI_REQUIRED_CONTRACT_FIELDS as readonly string[]).includes(f),
      );
      if (contractMissing.length > 0) {
        contractsPending.push({
          id: row.contract_id,
          client_id: row.client_id,
          status: row.contract_status,
          pppoe_username: row.pppoe_username,
          access_medium: row.access_medium,
          access_technology: row.access_technology,
          client_name: row.client_name,
          plan_name: row.plan_name,
          missing_fields: contractMissing,
        });
      }
    }

    const clients = [...clientsMap.values()].map((row) => ({
      id: row.client_id,
      name: row.client_name,
      cpf_cnpj: row.cpf_cnpj,
      address_city: row.address_city,
      address_state: row.address_state,
      address_zip: row.address_zip,
      address_zone: row.address_zone,
      address_ibge_code: row.address_ibge_code,
      person_type: row.person_type,
      missing_fields: row.missing_fields,
    }));

    const clientsMissingZone = clients.filter((c) => c.missing_fields.includes('address_zone')).length;
    const clientsMissingIbge = clients.filter((c) => c.missing_fields.includes('address_ibge_code')).length;
    const clientsMissingPersonType = clients.filter((c) => c.missing_fields.includes('person_type')).length;
    const contractsMissingMedium = contractsPending.filter((c) =>
      (c.missing_fields as string[]).includes('access_medium'),
    ).length;
    const contractsMissingTechnology = contractsPending.filter((c) =>
      (c.missing_fields as string[]).includes('access_technology'),
    ).length;

    return {
      counts: {
        clients_total: clients.length,
        clients_missing_zone: clientsMissingZone,
        clients_missing_ibge: clientsMissingIbge,
        clients_missing_person_type: clientsMissingPersonType,
        contracts_total: contractsPending.length,
        contracts_missing_medium: contractsMissingMedium,
        contracts_missing_technology: contractsMissingTechnology,
      },
      clients,
      contracts: contractsPending,
    };
  }

  async gerarArquivo(slug: string, year: number, month: number) {
    const cnpj = await this.getProviderCnpj(slug);
    const contracts = await this.fetchEligibleContracts(slug);

    const excluded: Array<{
      contract_id: number;
      client_id: number;
      client_name: string;
      contract_status: string;
      pppoe_username: string | null;
      plan_name: string | null;
      missing_fields: string[];
    }> = [];

    const grouped = new Map<string, DiciScmCsvRow>();

    for (const row of contracts) {
      const missing = this.collectMissingFields(row);
      if (missing.length > 0) {
        excluded.push({
          contract_id: row.contract_id,
          client_id: row.client_id,
          client_name: row.client_name,
          contract_status: row.contract_status,
          pppoe_username: row.pppoe_username,
          plan_name: row.plan_name,
          missing_fields: missing,
        });
        continue;
      }

      const clientType = mapPersonTypeToDici(row.person_type);
      const attendanceType = mapAddressZoneToDici(row.address_zone);
      const ibgeCode = String(row.address_ibge_code || '').replace(/\D/g, '');

      if (!clientType || !attendanceType || ibgeCode.length !== 7) {
        excluded.push({
          contract_id: row.contract_id,
          client_id: row.client_id,
          client_name: row.client_name,
          contract_status: row.contract_status,
          pppoe_username: row.pppoe_username,
          plan_name: row.plan_name,
          missing_fields: [
            ...missing,
            ...(!clientType ? ['person_type'] : []),
            ...(!attendanceType ? ['address_zone'] : []),
            ...(ibgeCode.length !== 7 ? ['address_ibge_code'] : []),
          ],
        });
        continue;
      }

      const baseRow: Omit<DiciScmCsvRow, 'accessCount'> = {
        cnpj,
        year,
        month,
        ibgeCode,
        clientType,
        attendanceType,
        accessMedium: row.access_medium!,
        productType: 'internet',
        accessTechnology: row.access_technology!,
        velocityMbps: Number(row.download_mbps ?? 0),
      };

      const key = diciScmRowKey(baseRow);
      const existing = grouped.get(key);
      if (existing) {
        existing.accessCount += 1;
      } else {
        grouped.set(key, { ...baseRow, accessCount: 1 });
      }
    }

    const csvRows = [...grouped.values()].sort((a, b) => {
      const left = `${a.ibgeCode}|${a.clientType}|${a.velocityMbps}|${a.accessTechnology}`;
      const right = `${b.ibgeCode}|${b.clientType}|${b.velocityMbps}|${b.accessTechnology}`;
      return left.localeCompare(right);
    });

    const csvContent = buildDiciScmCsvContent(csvRows);
    const monthLabel = String(month).padStart(2, '0');

    return {
      reference_year: year,
      reference_month: month,
      included_contracts: contracts.length - excluded.length,
      excluded_contracts: excluded.length,
      grouped_rows: csvRows.length,
      excluded,
      filename: `dici-scm-${year}-${monthLabel}.csv`,
      csv_base64: Buffer.from(csvContent, 'utf8').toString('base64'),
      csv_encoding: 'UTF-8-BOM',
      csv_delimiter: ';',
      csv_line_ending: 'CRLF',
    };
  }
}
