import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CashflowFilterDto } from './dto/cashflow-filter.dto';
import { nasLinkedToPopExpr } from '../nas/nas-pop.util';

@Injectable()
export class CashflowService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  /** Converte DATE do MySQL para YYYY-MM-DD sem cortar o toString() (que vira "Mon Aug 10" / ano 2001). */
  private toDateOnly(value: unknown): string {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      const y = value.getFullYear();
      const m = String(value.getMonth() + 1).padStart(2, '0');
      const d = String(value.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const raw = String(value ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    return raw;
  }

  private nasResolutionExprs(schema: string, contractAlias = 'c') {
    const nasIdExpr = `COALESCE(
      ${contractAlias}.nas_id,
      (SELECT n2.id FROM \`${schema}\`.\`nas\` n2
        WHERE ${nasLinkedToPopExpr(schema, 'n2', `${contractAlias}.pop_id`)} AND n2.is_active = 1
        ORDER BY n2.id LIMIT 1),
      (SELECT ps.nas_id FROM \`${schema}\`.\`pppoe_sessions\` ps
        WHERE ps.contract_id = ${contractAlias}.id
        ORDER BY ps.connected_at DESC LIMIT 1)
    )`;

    const nasNameExpr = `COALESCE(
      n.name,
      (SELECT n2.name FROM \`${schema}\`.\`nas\` n2
        WHERE ${nasLinkedToPopExpr(schema, 'n2', `${contractAlias}.pop_id`)} AND n2.is_active = 1
        ORDER BY n2.id LIMIT 1),
      (SELECT n3.name FROM \`${schema}\`.\`pppoe_sessions\` ps
        INNER JOIN \`${schema}\`.\`nas\` n3 ON n3.id = ps.nas_id
        WHERE ps.contract_id = ${contractAlias}.id
        ORDER BY ps.connected_at DESC LIMIT 1),
      'Sem NAS'
    )`;

    return { nasIdExpr, nasNameExpr };
  }

  async getOpenInvoicesByNas(slug: string) {
    const schema = this.schema(slug);
    const { nasIdExpr, nasNameExpr } = this.nasResolutionExprs(schema);

    const rows = await this.dataSource.query(
      `SELECT
        t.nas_id,
        t.nas_name,
        COUNT(DISTINCT t.client_id) AS clients_count,
        SUM(t.total) AS total_open,
        SUM(CASE WHEN t.due_date < CURDATE() THEN t.total ELSE 0 END) AS total_overdue
      FROM (
        SELECT
          i.client_id,
          i.total,
          i.due_date,
          ${nasIdExpr} AS nas_id,
          ${nasNameExpr} AS nas_name
        FROM \`${schema}\`.\`invoices\` i
        INNER JOIN \`${schema}\`.\`contracts\` c ON c.id = i.contract_id
        LEFT JOIN \`${schema}\`.\`nas\` n ON n.id = c.nas_id
        WHERE i.status IN ('pending', 'overdue')
      ) t
      GROUP BY t.nas_id, t.nas_name
      ORDER BY total_open DESC`,
    );

    return rows.map((row: Record<string, unknown>) => ({
      nas_id: row.nas_id != null ? +row.nas_id : null,
      nas_name: String(row.nas_name ?? 'Sem NAS'),
      clients_count: +row.clients_count,
      total_open: +row.total_open,
      total_overdue: +row.total_overdue,
    }));
  }

  async getOpenInvoicesDetailByNas(
    slug: string,
    filters: {
      nasId?: number;
      status?: string;
      dueDateFrom?: string;
      dueDateTo?: string;
    },
  ) {
    const schema = this.schema(slug);
    const { nasIdExpr, nasNameExpr } = this.nasResolutionExprs(schema);
    const params: unknown[] = [];
    let where = `WHERE i.status IN ('pending', 'overdue')`;

    const statusFilter = filters.status?.trim();
    if (statusFilter && statusFilter !== 'all') {
      where += ' AND i.status = ?';
      params.push(statusFilter);
    }

    if (filters.dueDateFrom) {
      where += ' AND i.due_date >= ?';
      params.push(filters.dueDateFrom);
    }

    if (filters.dueDateTo) {
      where += ' AND i.due_date <= ?';
      params.push(filters.dueDateTo);
    }

    let nasFilter = '';
    if (filters.nasId != null && !Number.isNaN(filters.nasId)) {
      nasFilter = 'WHERE resolved_nas_id = ?';
      params.push(filters.nasId);
    }

    const rows = await this.dataSource.query(
      `SELECT *
       FROM (
         SELECT
           ${nasIdExpr} AS nas_id,
           ${nasNameExpr} AS nas_name,
           cl.id AS client_id,
           cl.name AS client_name,
           i.id AS invoice_id,
           i.total AS amount,
           DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date,
           i.status,
           i.reference_month,
           ${nasIdExpr} AS resolved_nas_id
         FROM \`${schema}\`.\`invoices\` i
         INNER JOIN \`${schema}\`.\`contracts\` c ON c.id = i.contract_id
         INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = i.client_id
         LEFT JOIN \`${schema}\`.\`nas\` n ON n.id = c.nas_id
         ${where}
       ) detail
       ${nasFilter}
       ORDER BY nas_name, due_date ASC`,
      params,
    );

    const groups = new Map<
      string,
      {
        nas_id: number | null;
        nas_name: string;
        total_open: number;
        total_overdue: number;
        invoices: Array<{
          client_id: number;
          client_name: string;
          invoice_id: number;
          amount: number;
          due_date: string;
          status: string;
          reference_month: string;
        }>;
      }
    >();

    const today = new Date().toISOString().slice(0, 10);

    for (const row of rows) {
      const key = row.nas_id != null ? String(row.nas_id) : 'null';
      if (!groups.has(key)) {
        groups.set(key, {
          nas_id: row.nas_id != null ? +row.nas_id : null,
          nas_name: String(row.nas_name ?? 'Sem NAS'),
          total_open: 0,
          total_overdue: 0,
          invoices: [],
        });
      }

      const group = groups.get(key)!;
      const amount = +row.amount;
      const dueDate = this.toDateOnly(row.due_date);
      group.total_open += amount;
      if (row.status === 'overdue' || dueDate < today) {
        group.total_overdue += amount;
      }
      group.invoices.push({
        client_id: +row.client_id,
        client_name: String(row.client_name),
        invoice_id: +row.invoice_id,
        amount,
        due_date: dueDate,
        status: String(row.status),
        reference_month: String(row.reference_month ?? ''),
      });
    }

    return Array.from(groups.values()).sort((a, b) => a.nas_name.localeCompare(b.nas_name));
  }

  private resolvePeriod(filters: CashflowFilterDto): { from: string; to: string } {
    if (filters.month) {
      const [year, month] = filters.month.split('-').map(Number);
      const lastDay = new Date(year, month, 0).getDate();
      return {
        from: `${filters.month}-01`,
        to: `${filters.month}-${String(lastDay).padStart(2, '0')}`,
      };
    }

    if (filters.dateFrom && filters.dateTo) {
      return { from: filters.dateFrom, to: filters.dateTo };
    }

    throw new BadRequestException('Informe month (YYYY-MM) ou dateFrom e dateTo');
  }

  async getSummary(slug: string, filters: CashflowFilterDto) {
    const schema = this.schema(slug);
    const period = this.resolvePeriod(filters);
    const fromDateTime = `${period.from} 00:00:00`;
    const toDateTime = `${period.to} 23:59:59`;

    const [clientInvoices] = await this.dataSource.query(
      `SELECT COALESCE(SUM(total), 0) AS total
       FROM \`${schema}\`.\`invoices\`
       WHERE status = 'paid'
         AND paid_at >= ?
         AND paid_at <= ?`,
      [fromDateTime, toDateTime],
    );

    const [accountsReceivable] = await this.dataSource.query(
      `SELECT COALESCE(SUM(received_amount), 0) AS total
       FROM \`${schema}\`.\`fin_accounts_receivable\`
       WHERE status = 'received'
         AND received_at >= ?
         AND received_at <= ?`,
      [fromDateTime, toDateTime],
    );

    const [manualIncome] = await this.dataSource.query(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM \`${schema}\`.\`fin_transactions\`
       WHERE type = 'income'
         AND transaction_date >= ?
         AND transaction_date <= ?`,
      [period.from, period.to],
    );

    const [accountsPayable] = await this.dataSource.query(
      `SELECT COALESCE(SUM(paid_amount), 0) AS total
       FROM \`${schema}\`.\`fin_accounts_payable\`
       WHERE status = 'paid'
         AND paid_at >= ?
         AND paid_at <= ?`,
      [fromDateTime, toDateTime],
    );

    const [financingInstallments] = await this.dataSource.query(
      `SELECT COALESCE(SUM(paid_amount), 0) AS total
       FROM \`${schema}\`.\`fin_financing_installments\`
       WHERE status = 'paid'
         AND paid_at >= ?
         AND paid_at <= ?`,
      [fromDateTime, toDateTime],
    );

    const [manualExpense] = await this.dataSource.query(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM \`${schema}\`.\`fin_transactions\`
       WHERE type = 'expense'
         AND transaction_date >= ?
         AND transaction_date <= ?`,
      [period.from, period.to],
    );

    const income = {
      client_invoices: +clientInvoices.total,
      accounts_receivable: +accountsReceivable.total,
      manual_transactions: +manualIncome.total,
      total: 0,
    };
    income.total = income.client_invoices + income.accounts_receivable + income.manual_transactions;

    const expense = {
      accounts_payable: +accountsPayable.total,
      financing_installments: +financingInstallments.total,
      manual_transactions: +manualExpense.total,
      total: 0,
    };
    expense.total = expense.accounts_payable + expense.financing_installments + expense.manual_transactions;

    return {
      period,
      income,
      expense,
      balance: income.total - expense.total,
    };
  }
}
