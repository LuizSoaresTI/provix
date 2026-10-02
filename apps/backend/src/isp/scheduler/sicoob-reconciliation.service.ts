import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SicoobService } from '../gateways/sicoob/sicoob.service';

const RECENT_LIMIT = 120;
const BACKLOG_LIMIT = 40;
const EARLY_LIMIT = 40;

@Injectable()
export class SicoobReconciliationService implements OnModuleInit {
  private readonly logger = new Logger(SicoobReconciliationService.name);
  private running = false;

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private sicoobService: SicoobService,
  ) {}

  onModuleInit() {
    setTimeout(() => {
      void this.runReconciliation('startup');
    }, 20000);
  }

  /** A cada 15 minutos — fallback quando o webhook Sicoob nao baixa a fatura. */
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
      this.logger.warn('Conciliacao Sicoob ja em andamento — pulando');
      return { checked: 0, settled: 0, errors: 0, skippedProviders: 0 };
    }
    this.running = true;
    const totals = { checked: 0, settled: 0, errors: 0, skippedProviders: 0 };

    try {
      this.logger.log(`Conciliacao Sicoob iniciada (${trigger})`);

      const providers = await this.dataSource.query(
        `SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')`,
      );

      for (const provider of providers) {
        const slug = String(provider.slug);
        try {
          const hasActive = await this.hasActiveSicoobAccount(slug);
          if (!hasActive) {
            totals.skippedProviders += 1;
            continue;
          }
          try {
            await this.sicoobService.ensureBoletoWebhookActive(slug);
          } catch (err: any) {
            this.logger.warn(
              `Sicoob conciliacao: webhook de boleto nao reativado slug=${slug}: ${err?.message || err}`,
            );
          }
          try {
            const pixStats = await this.sicoobService.reconcileRecentPixPayments(slug);
            totals.checked += pixStats.checked;
            totals.settled += pixStats.settled;
            totals.errors += pixStats.errors;
          } catch (err: any) {
            totals.errors += 1;
            this.logger.warn(
              `Sicoob conciliacao PIX: falha slug=${slug}: ${err?.message || err}`,
            );
          }
          const stats = await this.reconcileProvider(slug);
          totals.checked += stats.checked;
          totals.settled += stats.settled;
          totals.errors += stats.errors;
        } catch (err: any) {
          totals.errors += 1;
          this.logger.error(
            `Sicoob conciliacao: falha no provedor slug=${slug}: ${err?.message || err}`,
          );
        }
      }

      this.logger.log(
        `Conciliacao Sicoob concluida (${trigger}): verificadas=${totals.checked} baixadas=${totals.settled} erros=${totals.errors} provedoresSemSicoobAtivo=${totals.skippedProviders}`,
      );
      return totals;
    } finally {
      this.running = false;
    }
  }

  async reconcileProvider(
    slug: string,
  ): Promise<{ checked: number; settled: number; errors: number }> {
    const stats = { checked: 0, settled: 0, errors: 0 };
    const recent = await this.dataSource.query(
      `
      SELECT id, payment_account_id
      FROM \`provix_isp_${slug}\`.invoices
      WHERE gateway = 'sicoob'
        AND status IN ('pending', 'overdue')
        AND gateway_charge_id REGEXP '^[0-9]+$'
        AND due_date BETWEEN DATE_SUB(CURDATE(), INTERVAL 45 DAY) AND DATE_ADD(CURDATE(), INTERVAL 2 DAY)
      ORDER BY due_date DESC, id DESC
      LIMIT ?
    `,
      [RECENT_LIMIT],
    );

    const bucket = (new Date().getHours() * 4 + Math.floor(new Date().getMinutes() / 15)) % 16;
    const backlog = await this.dataSource.query(
      `
      SELECT id, payment_account_id
      FROM \`provix_isp_${slug}\`.invoices
      WHERE gateway = 'sicoob'
        AND status IN ('pending', 'overdue')
        AND gateway_charge_id REGEXP '^[0-9]+$'
        AND due_date < DATE_SUB(CURDATE(), INTERVAL 45 DAY)
        AND due_date >= DATE_SUB(CURDATE(), INTERVAL 180 DAY)
        AND MOD(id, 16) = ?
      ORDER BY due_date DESC, id DESC
      LIMIT ?
    `,
      [bucket, BACKLOG_LIMIT],
    );

    const earlyBucket = bucket % 8;
    const early = await this.dataSource.query(
      `
      SELECT id, payment_account_id
      FROM \`provix_isp_${slug}\`.invoices
      WHERE gateway = 'sicoob'
        AND status IN ('pending', 'overdue')
        AND gateway_charge_id REGEXP '^[0-9]+$'
        AND due_date > DATE_ADD(CURDATE(), INTERVAL 2 DAY)
        AND due_date <= DATE_ADD(CURDATE(), INTERVAL 25 DAY)
        AND MOD(id, 8) = ?
      ORDER BY due_date ASC, id ASC
      LIMIT ?
    `,
      [earlyBucket, EARLY_LIMIT],
    );

    const seen = new Set<number>();
    const invoices = [...recent, ...backlog, ...early].filter((invoice) => {
      const id = Number(invoice.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });

    for (const invoice of invoices) {
      if (this.sicoobService.isEmitting()) {
        this.logger.log(
          `Sicoob conciliacao pausada slug=${slug}: emissao de boleto em andamento`,
        );
        break;
      }
      stats.checked += 1;
      try {
        const accountId =
          invoice.payment_account_id != null
            ? Number(invoice.payment_account_id)
            : undefined;
        const result = await this.sicoobService.reconcileInvoicePayment(
          slug,
          Number(invoice.id),
          accountId,
        );
        if (result.reconciled) {
          stats.settled += 1;
          this.logger.log(
            `Sicoob conciliacao: fatura #${invoice.id} slug=${slug} baixada (${result.situacao})`,
          );
        }
        await this.sleep(120);
      } catch (err: any) {
        stats.errors += 1;
        this.logger.error(
          `Sicoob conciliacao: erro fatura #${invoice.id} slug=${slug}: ${err?.message || err}`,
        );
      }
    }

    if (stats.checked > 0) {
      this.logger.log(
        `Sicoob conciliacao slug=${slug}: verificadas=${stats.checked} baixadas=${stats.settled} erros=${stats.errors}`,
      );
    }
    return stats;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async hasActiveSicoobAccount(slug: string): Promise<boolean> {
    try {
      const [row] = await this.dataSource.query(
        `
        SELECT id
        FROM \`provix_isp_${slug}\`.gateway_configs
        WHERE gateway = 'sicoob' AND active = 1 AND deleted_at IS NULL
        LIMIT 1
      `,
      );
      return !!row;
    } catch {
      const [row] = await this.dataSource.query(
        `
        SELECT id
        FROM \`provix_isp_${slug}\`.gateway_configs
        WHERE gateway = 'sicoob' AND active = 1
        LIMIT 1
      `,
      );
      return !!row;
    }
  }
}
