import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ContractsService } from '../contracts/contracts.service';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { PaymentPromisesService } from '../payment-promises/payment-promises.service';
import { NfcomService } from '../nfcom/nfcom.service';
import { InvoiceChargesService } from '../invoices/invoice-charges.service';

@Injectable()
export class BillingSchedulerService {
  private readonly logger = new Logger(BillingSchedulerService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private contractsService: ContractsService,
    private activityLogsService: ActivityLogsService,
    private paymentPromisesService: PaymentPromisesService,
    private nfcomService: NfcomService,
    private invoiceChargesService: InvoiceChargesService,
  ) {}

  /** Atualiza multa e juros diarios em faturas vencidas (todos os provedores). */
  @Cron('0 1 * * *')
  async runDailyLateChargesUpdate() {
    await this.invoiceChargesService.runDailyForAllProviders();
  }

  @Cron('0 6 * * *')
  async emitirNfcomAutomatico() {
    this.logger.log('Scheduler NFCom emissao automatica iniciado');

    const providers = await this.dataSource.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')`,
    );

    for (const provider of providers) {
      try {
        const schema = `provix_isp_${provider.slug}`;
        const [settings] = await this.dataSource.query(
          `SELECT nfcom_ativo FROM \`${schema}\`.provider_settings LIMIT 1`,
        );
        if (!settings?.nfcom_ativo) continue;
        await this.nfcomService.emissaoAutomaticaMensal(provider.slug);
      } catch (err: any) {
        this.logger.error(`Erro emissao NFCom para ${provider.slug}: ${err.message}`);
      }
    }

    this.logger.log('Scheduler NFCom emissao automatica concluido');
  }

  @Cron('0 9 * * *')
  async runDailyBlockCheck() {
    this.logger.log('Scheduler de bloqueio iniciado');

    const providers = await this.dataSource.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')`,
    );

    for (const provider of providers) {
      try {
        await this.processProviderBlocking(provider.slug);
      } catch (err: any) {
        this.logger.error(`Erro ao processar bloqueio para ${provider.slug}: ${err.message}`);
      }
    }

    this.logger.log('Scheduler de bloqueio concluido');
  }

  private async processProviderBlocking(slug: string) {
    const schema = `provix_isp_${slug}`;

    const [skipSetting] = await this.dataSource.query(
      `SELECT \`value\` FROM \`${schema}\`.\`isp_settings\`
       WHERE \`key\` = 'skip_weekend_blocking' LIMIT 1`,
    );
    const skipWeekendBlocking =
      skipSetting?.value === '1' || skipSetting?.value === 'true';
    const today = new Date();
    const dayOfWeek = today.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    if (isWeekend && skipWeekendBlocking) {
      this.logger.log(
        `${slug}: bloqueio automatico pulado (fim de semana, skip_weekend_blocking ativo)`,
      );
      return;
    }

    try {
      const expired = await this.paymentPromisesService.expireOverdue(slug);
      if (expired.expired > 0) {
        this.logger.log(`${slug}: ${expired.expired} promessa(s) de pagamento expirada(s)`);
      }
    } catch (err: any) {
      this.logger.error(`${slug}: erro ao expirar promessas: ${err.message}`);
    }

    const [gatewayConfig] = await this.dataSource.query(
      `SELECT block_days_after_due FROM \`${schema}\`.gateway_configs
       WHERE active = 1 ORDER BY id LIMIT 1`,
    );

    const toleranceDays = gatewayConfig?.block_days_after_due ?? 1;

    const overdueContracts = await this.dataSource.query(
      `
      SELECT DISTINCT
        ct.id AS contract_id,
        ct.client_id,
        MIN(i.due_date) AS oldest_due_date,
        SUM(i.total) AS total_overdue
      FROM \`${schema}\`.contracts ct
      JOIN \`${schema}\`.invoices i ON i.contract_id = ct.id
      WHERE ct.status = 'active'
        AND i.status IN ('pending', 'overdue')
        AND i.due_date < DATE_SUB(CURDATE(), INTERVAL ? DAY)
        AND ct.pppoe_username IS NOT NULL
        AND (ct.skip_auto_billing = 0 OR ct.skip_auto_billing IS NULL)
      GROUP BY ct.id, ct.client_id
    `,
      [toleranceDays],
    );

    if (overdueContracts.length === 0) {
      this.logger.log(`${slug}: nenhum contrato para bloquear`);
      return;
    }

    this.logger.log(`${slug}: ${overdueContracts.length} contratos para bloquear`);

    for (const row of overdueContracts) {
      try {
        const hasPromise = await this.paymentPromisesService.hasActivePromise(slug, row.contract_id);
        if (hasPromise) {
          this.logger.log(`${slug}: contrato ${row.contract_id} com promessa ativa — suspensao ignorada`);
          continue;
        }

        await this.dataSource.query(
          `
          UPDATE \`${schema}\`.invoices SET status = 'overdue', updated_at = NOW()
          WHERE contract_id = ? AND status IN ('pending', 'overdue')
            AND due_date < DATE_SUB(CURDATE(), INTERVAL ? DAY)
        `,
          [row.contract_id, toleranceDays],
        );

        await this.contractsService.suspendContract(slug, row.contract_id, {
          userName: 'Sistema',
        }, { cascadeUnified: true });

        const dueStr = row.oldest_due_date
          ? new Date(row.oldest_due_date).toLocaleDateString('pt-BR')
          : '-';
        const valor = parseFloat(row.total_overdue || 0).toFixed(2);

        await this.activityLogsService.log(slug, {
          clientId: row.client_id,
          contractId: row.contract_id,
          application: 'provix',
          userName: 'Sistema',
          relatedObject: `Contrato #${String(row.contract_id).slice(0, 8)}`,
          action: `Bloqueio automatico — fatura(s) vencida(s) desde ${dueStr} — Total em aberto: R$ ${valor}`,
        });

        this.logger.log(`${slug}: contrato ${row.contract_id} bloqueado`);
      } catch (err: any) {
        this.logger.error(`${slug}: erro ao bloquear contrato ${row.contract_id}: ${err.message}`);
      }
    }
  }
}
