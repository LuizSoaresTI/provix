import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EfiService } from '../gateways/efi/efi.service';

const BATCH_LIMIT = 80;

@Injectable()
export class EfiReconciliationService {
  private readonly logger = new Logger(EfiReconciliationService.name);
  private running = false;

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private efiService: EfiService,
  ) {}

  /** A cada 15 minutos — fallback quando o webhook Efí nao baixa a fatura. */
  @Cron('*/15 * * * *')
  async runScheduled(): Promise<void> {
    await this.runReconciliation('cron');
  }

  async runReconciliation(trigger = 'manual'): Promise<{
    checked: number;
    settled: number;
    errors: number;
    skippedProviders: number;
  }> {
    if (this.running) {
      this.logger.warn('Conciliacao Efi ja em andamento — pulando');
      return { checked: 0, settled: 0, errors: 0, skippedProviders: 0 };
    }
    this.running = true;
    const totals = { checked: 0, settled: 0, errors: 0, skippedProviders: 0 };

    try {
      this.logger.log(`Conciliacao Efi iniciada (${trigger})`);

      const providers = await this.dataSource.query(
        `SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')`,
      );

      for (const provider of providers) {
        const slug = String(provider.slug);
        try {
          const hasActive = await this.hasActiveEfiAccount(slug);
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
            `Efi conciliacao: falha no provedor slug=${slug}: ${err?.message || err}`,
          );
        }
      }

      this.logger.log(
        `Conciliacao Efi concluida (${trigger}): verificadas=${totals.checked} baixadas=${totals.settled} erros=${totals.errors} provedoresSemEfiAtiva=${totals.skippedProviders}`,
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
      SELECT id, payment_account_id, gateway_charge_id
      FROM \`provix_isp_${slug}\`.invoices
      WHERE gateway = 'efi'
        AND status IN ('pending', 'overdue')
        AND gateway_charge_id IS NOT NULL
        AND gateway_charge_id != ''
        AND gateway_charge_id REGEXP '^[0-9]+$'
      ORDER BY due_date ASC, id ASC
      LIMIT ?
    `,
      [limit],
    );

    for (const invoice of invoices) {
      stats.checked += 1;
      try {
        const accountId =
          invoice.payment_account_id != null
            ? Number(invoice.payment_account_id)
            : undefined;
        const result = await this.efiService.reconcileInvoicePayment(
          slug,
          String(invoice.id),
          accountId,
        );
        if (result.reconciled) {
          stats.settled += 1;
          this.logger.log(
            `Efi conciliacao: fatura #${invoice.id} slug=${slug} baixada (${result.message})`,
          );
        }
      } catch (err: any) {
        stats.errors += 1;
        this.logger.error(
          `Efi conciliacao: erro fatura #${invoice.id} slug=${slug}: ${err?.message || err}`,
        );
      }
    }

    if (stats.checked > 0) {
      this.logger.log(
        `Efi conciliacao slug=${slug}: verificadas=${stats.checked} baixadas=${stats.settled} erros=${stats.errors}`,
      );
    }
    return stats;
  }

  private async hasActiveEfiAccount(slug: string): Promise<boolean> {
    try {
      const [row] = await this.dataSource.query(
        `
        SELECT id
        FROM \`provix_isp_${slug}\`.gateway_configs
        WHERE gateway = 'efi' AND active = 1 AND deleted_at IS NULL
        LIMIT 1
      `,
      );
      return !!row;
    } catch {
      const [row] = await this.dataSource.query(
        `
        SELECT id
        FROM \`provix_isp_${slug}\`.gateway_configs
        WHERE gateway = 'efi' AND active = 1
        LIMIT 1
      `,
      );
      return !!row;
    }
  }
}
