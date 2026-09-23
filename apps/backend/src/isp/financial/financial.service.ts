import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class FinancialService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async searchInvoices(slug: string, query?: string) {
    if (!query || query.trim().length < 2) return [];

    const q = query.trim();
    const isNumeric = /^\d+$/.test(q);
    const schema = `provix_isp_${slug}`;

    return this.dataSource.query(
      `
      SELECT
        i.id,
        i.reference_month,
        i.amount,
        i.total,
        DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date,
        i.status,
        i.payment_method,
        i.gateway,
        i.paid_at,
        cl.id           AS client_id,
        cl.name         AS client_name,
        sp.name         AS service_plan_name,
        ct.id           AS contract_id
      FROM \`${schema}\`.invoices i
      JOIN \`${schema}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${schema}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${schema}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE cl.status = 'active'
        AND (
          cl.name LIKE ?
          ${isNumeric ? 'OR cl.id = ? OR i.id = ?' : ''}
        )
      ORDER BY i.due_date ASC, i.id ASC
      LIMIT 50
    `,
      isNumeric ? [`%${q}%`, parseInt(q, 10), parseInt(q, 10)] : [`%${q}%`],
    );
  }
}
