import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Contrato cancelado ou suspenso — nao inclui inactive. */
export const PENDING_COLLECTION_CONTRACT_STATUSES = ['cancelled', 'suspended'] as const;

export type PendingCollectionRow = {
  link_id: number;
  stock_item_id: number;
  product_id: number;
  product_name: string;
  serial_number: string | null;
  tombamento_code: string;
  item_status: string;
  client_id: number;
  client_name: string;
  contract_id: number;
  contract_status: string;
  contract_status_changed_at: string;
  days_since_status_change: number;
};

export type PendingCollectionSort = 'days_desc' | 'days_asc';

export type PendingCollectionFilters = {
  client_id?: number;
  contract_id?: number;
  page?: number;
  limit?: number;
  sort?: PendingCollectionSort;
};

export type PendingCollectionScopeResult = {
  has_pending: boolean;
  count: number;
  items: PendingCollectionRow[];
};

@Injectable()
export class StockPendingCollectionService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private mapRow(row: Record<string, unknown>): PendingCollectionRow {
    return {
      link_id: Number(row.link_id),
      stock_item_id: Number(row.stock_item_id),
      product_id: Number(row.product_id),
      product_name: String(row.product_name || ''),
      serial_number: (row.serial_number as string | null) ?? null,
      tombamento_code: String(row.tombamento_code || ''),
      item_status: String(row.item_status || ''),
      client_id: Number(row.client_id),
      client_name: String(row.client_name || ''),
      contract_id: Number(row.contract_id),
      contract_status: String(row.contract_status || ''),
      contract_status_changed_at: row.contract_status_changed_at as string,
      days_since_status_change: Number(row.days_since_status_change || 0),
    };
  }

  private buildPendingCollectionQuery(
    schema: string,
    filters: PendingCollectionFilters,
  ): { sql: string; countSql: string; params: unknown[] } {
    const statusPlaceholders = PENDING_COLLECTION_CONTRACT_STATUSES.map(() => '?').join(
      ', ',
    );

    let where = `
      WHERE csi.removed_at IS NULL
        AND c.status IN (${statusPlaceholders})
    `;
    const params: unknown[] = [...PENDING_COLLECTION_CONTRACT_STATUSES];

    if (filters.client_id) {
      where += ' AND c.client_id = ?';
      params.push(filters.client_id);
    }
    if (filters.contract_id) {
      where += ' AND csi.contract_id = ?';
      params.push(filters.contract_id);
    }

    const baseFrom = `
      FROM \`${schema}\`.\`contract_stock_items\` csi
      INNER JOIN \`${schema}\`.\`stock_items\` si ON si.id = csi.stock_item_id
      INNER JOIN \`${schema}\`.\`stock_products\` sp ON sp.id = si.product_id
      INNER JOIN \`${schema}\`.\`contracts\` c ON c.id = csi.contract_id
      INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = c.client_id
    `;

    const selectCols = `
      csi.id AS link_id,
      csi.stock_item_id,
      csi.contract_id,
      si.id AS item_id,
      si.serial_number,
      si.tombamento_code,
      si.status AS item_status,
      sp.id AS product_id,
      sp.name AS product_name,
      c.client_id,
      cl.name AS client_name,
      c.status AS contract_status,
      c.status_changed_at AS contract_status_changed_at,
      DATEDIFF(CURDATE(), DATE(c.status_changed_at)) AS days_since_status_change
    `;

    const orderBy =
      filters.sort === 'days_asc'
        ? 'days_since_status_change ASC, c.status_changed_at ASC, csi.id ASC'
        : 'days_since_status_change DESC, c.status_changed_at ASC, csi.id ASC';

    const sql = `
      SELECT ${selectCols}
      ${baseFrom}
      ${where}
      ORDER BY ${orderBy}
    `;

    const countSql = `
      SELECT COUNT(*) AS total
      ${baseFrom}
      ${where}
    `;

    return { sql, countSql, params };
  }

  async listPendingCollection(
    slug: string,
    filters: PendingCollectionFilters = {},
  ) {
    try {
      const schema = this.schema(slug);
      const page = filters.page && filters.page > 0 ? filters.page : 1;
      const limit =
        filters.limit && filters.limit > 0 ? Math.min(filters.limit, 200) : 50;
      const offset = (page - 1) * limit;

      const { sql, countSql, params } = this.buildPendingCollectionQuery(
        schema,
        filters,
      );

      const [countRow] = await this.dataSource.query(countSql, params);
      const total = Number(countRow?.total || 0);

      const rows = await this.dataSource.query(
        `${sql} LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      );

      return {
        rows: rows.map((row: Record<string, unknown>) => this.mapRow(row)),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      };
    } catch {
      throw new BadRequestException(
        'Erro ao listar equipamentos pendentes de recolhimento',
      );
    }
  }

  async getPendingCollectionReport(
    slug: string,
    filters: Pick<PendingCollectionFilters, 'page' | 'limit'> = {},
  ) {
    return this.listPendingCollection(slug, filters);
  }

  async getPendingCollectionForClient(
    slug: string,
    clientId: number,
  ): Promise<PendingCollectionScopeResult> {
    const { rows, total } = await this.listPendingCollection(slug, {
      client_id: clientId,
      page: 1,
      limit: 200,
    });
    return {
      has_pending: total > 0,
      count: total,
      items: rows,
    };
  }

  async getPendingCollectionForContract(
    slug: string,
    contractId: number,
  ): Promise<PendingCollectionScopeResult> {
    const { rows, total } = await this.listPendingCollection(slug, {
      contract_id: contractId,
      page: 1,
      limit: 200,
    });
    return {
      has_pending: total > 0,
      count: total,
      items: rows,
    };
  }

  async hasPendingCollectionForClient(
    slug: string,
    clientId: number,
  ): Promise<boolean> {
    const result = await this.getPendingCollectionForClient(slug, clientId);
    return result.has_pending;
  }

  async hasPendingCollectionForContract(
    slug: string,
    contractId: number,
  ): Promise<boolean> {
    const result = await this.getPendingCollectionForContract(slug, contractId);
    return result.has_pending;
  }
}
