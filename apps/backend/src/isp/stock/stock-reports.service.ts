import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

type BalanceFilters = {
  location_id?: number;
  product_id?: number;
  page?: number;
  limit?: number;
};

type MovementFilters = {
  date_from?: string;
  date_to?: string;
  movement_type?: string;
  product_id?: number;
  location_id?: number;
  contract_id?: number;
  page?: number;
  limit?: number;
};

@Injectable()
export class StockReportsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async getSaldoEstoque(slug: string, filters: BalanceFilters) {
    try {
      const schema = this.schema(slug);
      const page = filters.page && filters.page > 0 ? filters.page : 1;
      const limit = filters.limit && filters.limit > 0 ? Math.min(filters.limit, 200) : 50;
      const offset = (page - 1) * limit;

      const filterParams: unknown[] = [];
      if (filters.location_id) filterParams.push(filters.location_id);
      if (filters.product_id) filterParams.push(filters.product_id);

      let serialWhere =
        "WHERE si.status = 'em_estoque' AND p.tracks_serial = 1 AND p.is_active = 1 AND sl.is_active = 1";
      let qtyWhere =
        'WHERE p.tracks_serial = 0 AND p.is_active = 1 AND sl.is_active = 1';

      if (filters.location_id) {
        serialWhere += ' AND sl.id = ?';
        qtyWhere += ' AND x.location_id = ?';
      }
      if (filters.product_id) {
        serialWhere += ' AND p.id = ?';
        qtyWhere += ' AND p.id = ?';
      }

      const unionParams = [...filterParams, ...filterParams];

      const serialSql = `
        SELECT
          sl.id AS location_id,
          sl.name AS location_name,
          p.id AS product_id,
          p.name AS product_name,
          p.category,
          p.unit_of_measure,
          p.min_stock_alert,
          1 AS tracks_serial,
          COUNT(si.id) AS quantity
        FROM \`${schema}\`.\`stock_items\` si
        INNER JOIN \`${schema}\`.\`stock_products\` p ON p.id = si.product_id
        INNER JOIN \`${schema}\`.\`stock_locations\` sl ON sl.id = si.current_location_id
        ${serialWhere}
        GROUP BY sl.id, sl.name, p.id, p.name, p.category, p.unit_of_measure, p.min_stock_alert
      `;

      const qtySql = `
        SELECT
          sl.id AS location_id,
          sl.name AS location_name,
          p.id AS product_id,
          p.name AS product_name,
          p.category,
          p.unit_of_measure,
          p.min_stock_alert,
          0 AS tracks_serial,
          x.quantity
        FROM (
          SELECT
            m.product_id,
            m.location_id,
            SUM(m.delta) AS quantity
          FROM (
            SELECT sm.product_id, sm.destination_location_id AS location_id, sm.quantity AS delta
            FROM \`${schema}\`.\`stock_movements\` sm
            WHERE sm.item_id IS NULL
              AND sm.product_id IS NOT NULL
              AND sm.destination_location_id IS NOT NULL
              AND sm.movement_type IN (
                'entrada_compra', 'entrada_correcao',
                'entrada_devolucao_cliente', 'entrada_devolucao_tecnico'
              )
            UNION ALL
            SELECT sm.product_id, sm.destination_location_id, sm.quantity
            FROM \`${schema}\`.\`stock_movements\` sm
            WHERE sm.item_id IS NULL
              AND sm.product_id IS NOT NULL
              AND sm.destination_location_id IS NOT NULL
              AND sm.movement_type = 'transferencia'
            UNION ALL
            SELECT sm.product_id, sm.origin_location_id, (sm.quantity * -1)
            FROM \`${schema}\`.\`stock_movements\` sm
            WHERE sm.item_id IS NULL
              AND sm.product_id IS NOT NULL
              AND sm.origin_location_id IS NOT NULL
              AND sm.movement_type IN (
                'saida_correcao', 'saida_tecnico', 'saida_cliente', 'saida_baixa'
              )
            UNION ALL
            SELECT sm.product_id, sm.origin_location_id, (sm.quantity * -1)
            FROM \`${schema}\`.\`stock_movements\` sm
            WHERE sm.item_id IS NULL
              AND sm.product_id IS NOT NULL
              AND sm.origin_location_id IS NOT NULL
              AND sm.movement_type = 'transferencia'
          ) m
          GROUP BY m.product_id, m.location_id
          HAVING SUM(m.delta) > 0
        ) x
        INNER JOIN \`${schema}\`.\`stock_products\` p ON p.id = x.product_id
        INNER JOIN \`${schema}\`.\`stock_locations\` sl ON sl.id = x.location_id
        ${qtyWhere}
      `;

      const unionSql = `
        SELECT
          location_id,
          location_name,
          product_id,
          product_name,
          category,
          unit_of_measure,
          min_stock_alert,
          tracks_serial,
          quantity
        FROM (
          ${serialSql}
          UNION ALL
          ${qtySql}
        ) saldo
        ORDER BY location_name ASC, product_name ASC
      `;

      const countRows = await this.dataSource.query(
        `SELECT COUNT(*) AS total FROM (${unionSql}) counted`,
        unionParams,
      );
      const total = Number(countRows[0]?.total || 0);

      const rows = await this.dataSource.query(
        `${unionSql} LIMIT ? OFFSET ?`,
        [...unionParams, limit, offset],
      );

      const enriched = rows.map((row: Record<string, unknown>) => {
        const quantity = Number(row.quantity || 0);
        const minAlert =
          row.min_stock_alert != null ? Number(row.min_stock_alert) : null;
        const belowMinimum =
          minAlert != null && minAlert > 0 && quantity < minAlert;

        return {
          location_id: row.location_id,
          location_name: row.location_name,
          product_id: row.product_id,
          product_name: row.product_name,
          category: row.category,
          unit_of_measure: row.unit_of_measure,
          tracks_serial: !!row.tracks_serial,
          quantity,
          min_stock_alert: minAlert,
          below_minimum: belowMinimum,
        };
      });

      return {
        rows: enriched,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      };
    } catch {
      throw new BadRequestException('Erro ao gerar relatorio de saldo de estoque');
    }
  }

  async getHistoricoMovimentacoes(slug: string, filters: MovementFilters) {
    try {
      const schema = this.schema(slug);
      const page = filters.page && filters.page > 0 ? filters.page : 1;
      const limit = filters.limit && filters.limit > 0 ? Math.min(filters.limit, 200) : 50;
      const offset = (page - 1) * limit;

      let where = 'WHERE 1=1';
      const params: unknown[] = [];

      if (filters.date_from) {
        where += ' AND DATE(sm.occurred_at) >= ?';
        params.push(filters.date_from);
      }
      if (filters.date_to) {
        where += ' AND DATE(sm.occurred_at) <= ?';
        params.push(filters.date_to);
      }
      if (filters.movement_type) {
        where += ' AND sm.movement_type = ?';
        params.push(filters.movement_type);
      }
      if (filters.product_id) {
        where += ' AND (sm.product_id = ? OR si.product_id = ?)';
        params.push(filters.product_id, filters.product_id);
      }
      if (filters.location_id) {
        where +=
          ' AND (sm.origin_location_id = ? OR sm.destination_location_id = ?)';
        params.push(filters.location_id, filters.location_id);
      }
      if (filters.contract_id) {
        where += ' AND sm.contract_id = ?';
        params.push(filters.contract_id);
      }

      const baseFrom = `
        FROM \`${schema}\`.\`stock_movements\` sm
        LEFT JOIN \`${schema}\`.\`stock_items\` si ON si.id = sm.item_id
        LEFT JOIN \`${schema}\`.\`stock_products\` sp
          ON sp.id = COALESCE(sm.product_id, si.product_id)
        LEFT JOIN \`${schema}\`.\`stock_locations\` ol ON ol.id = sm.origin_location_id
        LEFT JOIN \`${schema}\`.\`stock_locations\` dl ON dl.id = sm.destination_location_id
        LEFT JOIN \`${schema}\`.\`isp_users\` tu ON tu.id = sm.destination_technician_id
        LEFT JOIN \`${schema}\`.\`isp_users\` pu ON pu.id = sm.performed_by_user_id
        LEFT JOIN \`${schema}\`.\`contracts\` c ON c.id = sm.contract_id
        LEFT JOIN \`${schema}\`.\`clients\` cl ON cl.id = c.client_id
      `;

      const selectCols = `
        sm.id,
        sm.movement_type,
        sm.occurred_at,
        sm.quantity,
        sm.notes,
        sm.item_id,
        sm.product_id,
        sm.contract_id,
        si.tombamento_code,
        si.serial_number,
        sp.id AS resolved_product_id,
        sp.name AS product_name,
        ol.id AS origin_location_id,
        ol.name AS origin_location_name,
        dl.id AS destination_location_id,
        dl.name AS destination_location_name,
        tu.id AS destination_technician_id,
        tu.name AS destination_technician_name,
        pu.id AS performed_by_user_id,
        pu.name AS performed_by_name,
        cl.name AS client_name
      `;

      const [countRow] = await this.dataSource.query(
        `SELECT COUNT(*) AS total ${baseFrom} ${where}`,
        params,
      );
      const total = Number(countRow?.total || 0);

      const rows = await this.dataSource.query(
        `SELECT ${selectCols} ${baseFrom} ${where}
         ORDER BY sm.occurred_at DESC, sm.id DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      );

      return {
        rows,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      };
    } catch {
      throw new BadRequestException('Erro ao gerar historico de movimentacoes');
    }
  }
}
