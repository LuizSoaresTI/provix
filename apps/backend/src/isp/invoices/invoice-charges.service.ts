import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  billingTodayString,
  calculateLateCharges,
  isInvoicePastDue,
} from './invoice-late-charges.util';

type InvoiceRow = {
  id: number;
  amount: number | string;
  discount: number | string;
  due_date: string | Date;
  status: string;
  fine?: number | string;
  interest?: number | string;
  total?: number | string;
};

@Injectable()
export class InvoiceChargesService {
  private readonly logger = new Logger(InvoiceChargesService.name);

  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  private async getBillingSettings(schema: string): Promise<Record<string, string>> {
    const rows = await this.dataSource.query(
      `SELECT \`key\`, value FROM \`${schema}\`.\`isp_settings\`
       WHERE \`key\` IN ('fine_percentage', 'interest_daily')`,
    );
    const settings: Record<string, string> = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    return settings;
  }

  private chargesChanged(inv: InvoiceRow, charges: ReturnType<typeof calculateLateCharges>): boolean {
    return (
      +(+inv.fine || 0).toFixed(2) !== charges.fine ||
      +(+inv.interest || 0).toFixed(2) !== charges.interest ||
      +(+inv.total || 0).toFixed(2) !== charges.total ||
      inv.status !== charges.status
    );
  }

  private openInvoiceFilterSql(alias = ''): string {
    const col = (name: string) => (alias ? `${alias}.${name}` : name);
    return `
      ${col('status')} IN ('pending', 'overdue')
      AND (
        ${col('due_date')} < ?
        OR ${col('status')} = 'overdue'
        OR IFNULL(${col('fine')}, 0) > 0
        OR IFNULL(${col('interest')}, 0) > 0
      )
    `;
  }

  private async applyCharges(
    schema: string,
    inv: InvoiceRow,
    settings: Record<string, string>,
  ): Promise<boolean> {
    const charges = isInvoicePastDue(inv.due_date, inv.status)
      ? calculateLateCharges(
          +inv.amount,
          +inv.discount || 0,
          inv.due_date,
          new Date(),
          settings,
        )
      : {
          fine: 0,
          interest: 0,
          total: +(+(inv.amount) - (+inv.discount || 0)).toFixed(2),
          status: 'pending' as const,
          daysLate: 0,
        };

    if (!this.chargesChanged(inv, charges)) {
      return false;
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`invoices\`
       SET status = ?, fine = ?, interest = ?, total = ?, updated_at = NOW()
       WHERE id = ? AND status IN ('pending', 'overdue')`,
      [charges.status, charges.fine, charges.interest, charges.total, inv.id],
    );
    return true;
  }

  async refreshOverdueForProvider(providerSlug: string): Promise<{ updated: number }> {
    const schema = this.schema(providerSlug);
    const settings = await this.getBillingSettings(schema);
    const today = billingTodayString();

    const invoices: InvoiceRow[] = await this.dataSource.query(
      `SELECT id, amount, discount, due_date, status, fine, interest, total
       FROM \`${schema}\`.\`invoices\`
       WHERE ${this.openInvoiceFilterSql()}`,
      [today],
    );

    let updated = 0;
    for (const inv of invoices) {
      if (await this.applyCharges(schema, inv, settings)) {
        updated++;
      }
    }

    return { updated };
  }

  async refreshInvoice(providerSlug: string, invoiceId: number | string): Promise<boolean> {
    const schema = this.schema(providerSlug);
    const settings = await this.getBillingSettings(schema);

    const [inv] = await this.dataSource.query(
      `SELECT id, amount, discount, due_date, status, fine, interest, total
       FROM \`${schema}\`.\`invoices\`
       WHERE id = ? AND status IN ('pending', 'overdue')
       LIMIT 1`,
      [invoiceId],
    );

    if (!inv) return false;
    return this.applyCharges(schema, inv, settings);
  }

  async refreshForClient(
    providerSlug: string,
    clientId: string | number,
    contractId?: string | number,
  ): Promise<{ updated: number }> {
    const schema = this.schema(providerSlug);
    const settings = await this.getBillingSettings(schema);
    const today = billingTodayString();

    let sql = `
      SELECT i.id, i.amount, i.discount, i.due_date, i.status, i.fine, i.interest, i.total
      FROM \`${schema}\`.\`invoices\` i
      JOIN \`${schema}\`.\`contracts\` ct ON ct.id = i.contract_id
      WHERE ct.client_id = ?
        AND ${this.openInvoiceFilterSql('i')}
    `;
    const params: Array<string | number> = [clientId, today];
    if (contractId) {
      sql += ' AND ct.id = ?';
      params.push(contractId);
    }

    const invoices: InvoiceRow[] = await this.dataSource.query(sql, params);
    let updated = 0;
    for (const inv of invoices) {
      if (await this.applyCharges(schema, inv, settings)) {
        updated++;
      }
    }
    return { updated };
  }

  async runDailyForAllProviders(): Promise<void> {
    this.logger.log('Scheduler multa/juros — inicio');
    const providers = await this.dataSource.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
    );

    let totalUpdated = 0;
    for (const provider of providers) {
      try {
        const { updated } = await this.refreshOverdueForProvider(provider.slug);
        totalUpdated += updated;
        if (updated > 0) {
          this.logger.log(`${provider.slug}: ${updated} fatura(s) com multa/juros atualizados`);
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`${provider.slug}: erro ao atualizar multa/juros — ${message}`);
      }
    }

    this.logger.log(`Scheduler multa/juros — concluido (${totalUpdated} fatura(s) atualizadas)`);
  }
}
