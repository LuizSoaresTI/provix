import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LytexService } from '../gateways/lytex/lytex.service';

const BATCH_LIMIT = 100;

@Injectable()
export class LytexReconciliationService {
  private readonly logger = new Logger(LytexReconciliationService.name);
  private running = false;

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private lytexService: LytexService,
  ) {}

  /** A cada 15 minutos — fallback quando o webhook Lytex nao confirma o pagamento. */
  @Cron('*/15 * * * *')
  async runScheduled(): Promise<void> {
    await this.runReconciliation('cron');
  }

  /** Execucao manual (testes ou diagnostico). */
  async runReconciliation(trigger = 'manual'): Promise<{
    checked: number;
    settled: number;
    errors: number;
    skippedProviders: number;
  }> {
    if (this.running) {
      this.logger.warn('Conciliacao Lytex ja em andamento — pulando');
      return { checked: 0, settled: 0, errors: 0, skippedProviders: 0 };
    }
    this.running = true;
    const totals = { checked: 0, settled: 0, errors: 0, skippedProviders: 0 };

    try {
      this.logger.log(`Conciliacao Lytex iniciada (${trigger})`);

      const providers = await this.dataSource.query(
        `SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')`,
      );

      for (const provider of providers) {
        const slug = String(provider.slug);
        try {
          const hasActive = await this.hasActiveLytexAccount(slug);
          if (!hasActive) {
            totals.skippedProviders += 1;
            continue;
          }
          const stats = await this.reconcileProvider(slug, BATCH_LIMIT);
          totals.checked += stats.checked;
          totals.settled += stats.settled;
          totals.errors += stats.errors;
        } catch (err: any) {
          totals.errors += 1;
          this.logger.error(
            `Lytex conciliacao: falha no provedor slug=${slug}: ${err?.message || err}`,
          );
        }
      }

      this.logger.log(
        `Conciliacao Lytex concluida (${trigger}): verificadas=${totals.checked} baixadas=${totals.settled} erros=${totals.errors} provedoresSemLytexAtiva=${totals.skippedProviders}`,
      );
      return totals;
    } finally {
      this.running = false;
    }
  }

  async reconcileProvider(
    slug: string,
    limit = BATCH_LIMIT,
  ): Promise<{ checked: number; settled: number; errors: number }> {
    const stats = { checked: 0, settled: 0, errors: 0 };
    const invoices = await this.dataSource.query(
      `
      SELECT id, status, total, amount, discount, payment_account_id, gateway_charge_id
      FROM \`provix_isp_${slug}\`.invoices
      WHERE gateway = 'lytex'
        AND status IN ('pending', 'overdue')
        AND gateway_charge_id IS NOT NULL
        AND gateway_charge_id != ''
      ORDER BY due_date ASC, id ASC
      LIMIT ?
    `,
      [limit],
    );

    for (const invoice of invoices) {
      stats.checked += 1;
      try {
        const result = await this.lytexService.confirmAndSettleInvoice(
          slug,
          invoice,
          String(invoice.gateway_charge_id),
          { source: 'reconciliation' },
        );
        if (result === 'settled') {
          stats.settled += 1;
        } else if (result === 'failed') {
          stats.errors += 1;
        }
      } catch (err: any) {
        stats.errors += 1;
        this.logger.error(
          `Lytex conciliacao: erro fatura #${invoice.id} slug=${slug}: ${err?.message || err}`,
        );
      }
    }

    if (stats.checked > 0) {
      this.logger.log(
        `Lytex conciliacao slug=${slug}: verificadas=${stats.checked} baixadas=${stats.settled} erros=${stats.errors}`,
      );
    }
    return stats;
  }

  private async hasActiveLytexAccount(slug: string): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `
      SELECT id
      FROM \`provix_isp_${slug}\`.gateway_configs
      WHERE gateway = 'lytex' AND active = 1 AND deleted_at IS NULL
      LIMIT 1
    `,
    );
    return !!row;
  }
}
