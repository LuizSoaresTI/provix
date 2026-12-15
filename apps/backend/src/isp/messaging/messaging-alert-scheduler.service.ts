import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MessagingSenderService } from './messaging-sender.service';
import { MessagingInvoiceBoletoService } from './messaging-invoice-boleto.service';
import { buildBillingTemplateVars, fillMessageTemplate } from './messaging-template.util';
import { messagingChargeLink } from './messaging-app-url.util';
import { messagingTablesReady } from './messaging-schema.util';

type ActiveAlertRule = {
  id: number;
  messaging_config_id: number;
  description: string;
  days_offset: number;
  message_template: string;
  contract_statuses: string;
  weekdays: string | null;
  pop_ids: string | null;
  attach_boleto: number;
  interval_seconds: number;
  driver: string;
};

type EligibleInvoice = {
  invoice_id: number;
  contract_id: number;
  client_id: number;
  due_date: string | Date;
  total: string | number;
  amount: string | number;
  discount: string | number;
  boleto_link: string | null;
  boleto_pdf: string | null;
  boleto_barcode: string | null;
  pix_qrcode: string | null;
  gateway: string | null;
  client_name: string;
  phone: string | null;
  whatsapp: string | null;
};

const ALERT_TABLES = [
  'messaging_configs',
  'messaging_alert_rules',
  'messaging_logs',
];

export type MessagingAlertRunSummary = {
  rulesProcessed: number;
  rulesSkippedWeekday: number;
  invoicesEvaluated: number;
  sent: number;
  skippedNoPhone: number;
  skippedActivePromise: number;
  skippedDedup: number;
  errors: number;
};

@Injectable()
export class MessagingAlertSchedulerService {
  private readonly logger = new Logger(MessagingAlertSchedulerService.name);
  private running = false;

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private messagingSenderService: MessagingSenderService,
    private messagingInvoiceBoletoService: MessagingInvoiceBoletoService,
  ) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  /**
   * 09:00 America/Sao_Paulo — aviso automatico no dia do vencimento (e demais
   * regras por days_offset). Qualquer provedor com conta ativa + regra ativa
   * entra no loop; quem nao tem chat/SMS configurado e ignorado.
   */
  @Cron('0 9 * * *', { timeZone: 'America/Sao_Paulo' })
  async runScheduled(): Promise<void> {
    await this.runAlerts('cron');
  }

  async runAlerts(trigger = 'manual'): Promise<{
    trigger: string;
    providers: number;
    totals: MessagingAlertRunSummary;
    byProvider: Record<string, MessagingAlertRunSummary>;
  }> {
    if (this.running) {
      this.logger.warn('Aviso automatico de mensageria ja em andamento — pulando');
      return {
        trigger,
        providers: 0,
        totals: this.emptySummary(),
        byProvider: {},
      };
    }

    this.running = true;
    const totals = this.emptySummary();
    const byProvider: Record<string, MessagingAlertRunSummary> = {};

    try {
      this.logger.log(`Aviso automatico de mensageria iniciado (${trigger})`);

      const providers = await this.dataSource.query(
        `SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')`,
      );

      for (const provider of providers) {
        const slug = String(provider.slug);
        try {
          if (
            !(await messagingTablesReady(this.dataSource, slug, ALERT_TABLES))
          ) {
            continue;
          }

          const summary = await this.runAlertsForProvider(slug);
          byProvider[slug] = summary;
          this.mergeSummary(totals, summary);
        } catch (err: any) {
          totals.errors += 1;
          this.logger.error(
            `Aviso automatico: falha no provedor slug=${slug}: ${err?.message || err}`,
          );
        }
      }

      this.logger.log(
        `Aviso automatico concluido (${trigger}): regras=${totals.rulesProcessed} ` +
          `faturas=${totals.invoicesEvaluated} enviadas=${totals.sent} ` +
          `semTelefone=${totals.skippedNoPhone} promessa=${totals.skippedActivePromise} ` +
          `dedup=${totals.skippedDedup} erros=${totals.errors}`,
      );

      return {
        trigger,
        providers: providers.length,
        totals,
        byProvider,
      };
    } finally {
      this.running = false;
    }
  }

  async runAlertsForProvider(
    slug: string,
    onlyRuleId?: number,
  ): Promise<MessagingAlertRunSummary> {
    const summary = this.emptySummary();
    const billing = await this.loadBillingContext(slug);
    let rules = await this.loadActiveRules(slug);
    if (onlyRuleId) {
      rules = rules.filter((rule) => Number(rule.id) === Number(onlyRuleId));
      if (!rules.length) {
        throw new NotFoundException('Regra de aviso ativa nao encontrada');
      }
    }

    for (const rule of rules) {
      // Teste de uma regra ignora o dia da semana: o clique e para disparar agora.
      if (!onlyRuleId && !(await this.isRuleAllowedToday(rule))) {
        summary.rulesSkippedWeekday += 1;
        continue;
      }

      summary.rulesProcessed += 1;
      const invoices = await this.findEligibleInvoices(slug, rule);
      summary.invoicesEvaluated += invoices.length;

      let hadPreviousSend = false;
      for (const invoice of invoices) {
        if (await this.hasActivePaymentPromise(slug, invoice.invoice_id)) {
          summary.skippedActivePromise += 1;
          continue;
        }

        if (await this.wasSentToday(slug, invoice.invoice_id, rule.id)) {
          summary.skippedDedup += 1;
          continue;
        }

        const destination = this.resolveDestination(invoice);
        if (!destination) {
          summary.skippedNoPhone += 1;
          this.logger.warn(
            `${slug}: fatura #${invoice.invoice_id} sem telefone/whatsapp — aviso nao enviado (regra #${rule.id})`,
          );
          continue;
        }

        if (hadPreviousSend && rule.interval_seconds > 0) {
          await this.sleep(rule.interval_seconds * 1000);
        }

        const isRdNexus = rule.driver === 'rd_nexus';
        let link = messagingChargeLink(slug, invoice.boleto_link);
        let pdf: string | undefined;
        let pdfTemplate = '';
        let fileName: string | undefined;
        let mimetype: string | undefined;

        if (!isRdNexus && Number(rule.attach_boleto) === 1) {
          const media = await this.messagingInvoiceBoletoService.resolveForInvoice(
            slug,
            invoice,
          );
          if (media.link) link = media.link;
          pdf = media.pdf?.trim() || undefined;
          pdfTemplate = media.pdfTemplate || '';
          fileName = media.fileName?.trim() || undefined;
          mimetype = media.mimetype?.trim() || undefined;
        }

        const templateVars = buildBillingTemplateVars({
          clientName: invoice.client_name || '',
          contractId: invoice.contract_id,
          clientId: invoice.client_id,
          invoiceId: invoice.invoice_id,
          amount: invoice.amount,
          discount: invoice.discount,
          total: invoice.total,
          dueDate: invoice.due_date,
          link,
          linhaDigitavel: invoice.boleto_barcode,
          pixCode: invoice.pix_qrcode,
          providerName: billing.providerName,
          finePercentage: billing.finePercentage,
          interestDaily: billing.interestDaily,
        });
        if (pdfTemplate) templateVars.pdf = pdfTemplate;

        const message = fillMessageTemplate(rule.message_template, templateVars);

        try {
          const result = await this.messagingSenderService.sendMessage(
            slug,
            rule.messaging_config_id,
            {
              to: destination,
              message,
              contractId: invoice.contract_id,
              invoiceId: invoice.invoice_id,
              clientId: invoice.client_id,
              link: isRdNexus ? undefined : link,
              pdf: isRdNexus ? undefined : pdf,
              fileName: isRdNexus ? undefined : fileName,
              mimetype: isRdNexus ? undefined : mimetype,
              purpose: 'billing',
            },
          );

          await this.attachAlertRuleId(slug, result.logId, rule.id);

          if (result.success) {
            summary.sent += 1;
          } else {
            summary.errors += 1;
          }

          hadPreviousSend = true;
        } catch (err: any) {
          summary.errors += 1;
          this.logger.error(
            `${slug}: erro ao enviar aviso fatura #${invoice.invoice_id} regra #${rule.id}: ${err?.message || err}`,
          );
        }
      }
    }

    if (summary.rulesProcessed > 0 || summary.invoicesEvaluated > 0) {
      this.logger.log(
        `${slug}: aviso automatico regras=${summary.rulesProcessed} faturas=${summary.invoicesEvaluated} ` +
          `enviadas=${summary.sent} semTelefone=${summary.skippedNoPhone} promessa=${summary.skippedActivePromise} ` +
          `dedup=${summary.skippedDedup} erros=${summary.errors}`,
      );
    }

    return summary;
  }

  private emptySummary(): MessagingAlertRunSummary {
    return {
      rulesProcessed: 0,
      rulesSkippedWeekday: 0,
      invoicesEvaluated: 0,
      sent: 0,
      skippedNoPhone: 0,
      skippedActivePromise: 0,
      skippedDedup: 0,
      errors: 0,
    };
  }

  private mergeSummary(
    target: MessagingAlertRunSummary,
    source: MessagingAlertRunSummary,
  ): void {
    target.rulesProcessed += source.rulesProcessed;
    target.rulesSkippedWeekday += source.rulesSkippedWeekday;
    target.invoicesEvaluated += source.invoicesEvaluated;
    target.sent += source.sent;
    target.skippedNoPhone += source.skippedNoPhone;
    target.skippedActivePromise += source.skippedActivePromise;
    target.skippedDedup += source.skippedDedup;
    target.errors += source.errors;
  }

  private async loadActiveRules(slug: string): Promise<ActiveAlertRule[]> {
    return this.dataSource.query(
      `
      SELECT mar.id, mar.messaging_config_id, mar.description, mar.days_offset,
             mar.message_template, mar.contract_statuses, mar.weekdays, mar.pop_ids,
             mar.attach_boleto, mc.interval_seconds, mc.driver
      FROM \`${this.schema(slug)}\`.messaging_alert_rules mar
      JOIN \`${this.schema(slug)}\`.messaging_configs mc ON mc.id = mar.messaging_config_id
      WHERE mar.active = 1
        AND mc.active = 1
        AND mc.deleted_at IS NULL
        AND mc.purpose_billing = 1
      ORDER BY mar.id ASC
    `,
    );
  }

  private async isRuleAllowedToday(rule: ActiveAlertRule): Promise<boolean> {
    if (!rule.weekdays?.trim()) {
      return true;
    }

    const allowed = rule.weekdays
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    if (!allowed.length) {
      return true;
    }

    const [row] = await this.dataSource.query(`SELECT DAYOFWEEK(CURDATE()) AS dow`);
    return allowed.includes(String(row.dow));
  }

  private parseCsv(value: string | null | undefined): string[] {
    if (!value?.trim()) {
      return [];
    }
    return value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  }

  private async findEligibleInvoices(
    slug: string,
    rule: ActiveAlertRule,
  ): Promise<EligibleInvoice[]> {
    const statuses = this.parseCsv(rule.contract_statuses);
    if (!statuses.length) {
      return [];
    }

    const statusPlaceholders = statuses.map(() => '?').join(', ');
    const params: any[] = [rule.days_offset, ...statuses];

    let popFilter = '';
    const popIds = this.parseCsv(rule.pop_ids);
    if (popIds.length) {
      popFilter = ` AND c.pop_id IN (${popIds.map(() => '?').join(', ')})`;
      params.push(...popIds);
    }

    return this.dataSource.query(
      `
      SELECT
        i.id AS invoice_id,
        i.contract_id,
        i.client_id,
        i.due_date,
        i.amount,
        i.discount,
        i.total,
        i.boleto_link,
        i.boleto_pdf,
        i.boleto_barcode,
        i.pix_qrcode,
        i.gateway,
        cl.name AS client_name,
        cl.phone,
        cl.whatsapp
      FROM \`${this.schema(slug)}\`.invoices i
      JOIN \`${this.schema(slug)}\`.contracts c ON c.id = i.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = c.client_id
      WHERE i.due_date = DATE_SUB(CURDATE(), INTERVAL ? DAY)
        AND i.status IN ('pending', 'overdue')
        AND c.status IN (${statusPlaceholders})
        AND (c.messaging_disabled = 0 OR c.messaging_disabled IS NULL)
        ${popFilter}
      ORDER BY i.id ASC
    `,
      params,
    );
  }

  private async hasActivePaymentPromise(
    slug: string,
    invoiceId: number,
  ): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `
      SELECT id
      FROM \`${this.schema(slug)}\`.payment_promises
      WHERE invoice_id = ? AND status = 'active'
      LIMIT 1
    `,
      [invoiceId],
    );
    return !!row;
  }

  /** So um envio com sucesso bloqueia nova tentativa no mesmo dia. Falha (503, timeout) pode ser reenviada. */
  private async wasSentToday(
    slug: string,
    invoiceId: number,
    ruleId: number,
  ): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `
      SELECT id
      FROM \`${this.schema(slug)}\`.messaging_logs
      WHERE invoice_id = ?
        AND alert_rule_id = ?
        AND status = 'sent'
        AND DATE(created_at) = CURDATE()
      LIMIT 1
    `,
      [invoiceId, ruleId],
    );
    return !!row;
  }

  private async loadBillingContext(slug: string): Promise<{
    providerName: string;
    finePercentage: number;
    interestDaily: number;
  }> {
    const [provider] = await this.dataSource.query(
      `SELECT trade_name, company_name FROM provix_core.providers WHERE slug = ? LIMIT 1`,
      [slug],
    );
    const rows: Array<{ key: string; value: string }> = await this.dataSource.query(
      `
      SELECT \`key\`, value
      FROM \`${this.schema(slug)}\`.isp_settings
      WHERE \`key\` IN ('fine_percentage', 'interest_daily')
    `,
    );
    const settings: Record<string, string> = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    return {
      providerName: String(provider?.trade_name || provider?.company_name || slug),
      finePercentage: Number(settings.fine_percentage || '2'),
      interestDaily: Number(settings.interest_daily || '0.033'),
    };
  }

  private resolveDestination(invoice: EligibleInvoice): string | null {
    const phone = String(invoice.phone ?? '').trim();
    if (phone) {
      return phone;
    }
    const whatsapp = String(invoice.whatsapp ?? '').trim();
    return whatsapp || null;
  }

  private async attachAlertRuleId(
    slug: string,
    logId: number,
    ruleId: number,
  ): Promise<void> {
    if (!logId) {
      return;
    }
    try {
      await this.dataSource.query(
        `
        UPDATE \`${this.schema(slug)}\`.messaging_logs
        SET alert_rule_id = ?
        WHERE id = ?
      `,
        [ruleId, logId],
      );
    } catch (err: any) {
      this.logger.error(
        `${slug}: falha ao vincular alert_rule_id=${ruleId} ao log #${logId}: ${err?.message || err}`,
      );
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
