import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MessagingSenderService } from './messaging-sender.service';
import { fillMessageTemplate, splitClientName } from './messaging-template.util';
import { messagingTablesReady } from './messaging-schema.util';

/**
 * Envio em lote. Preenche nome ({cliente}, {cliente1}, {cliente2}) e ids
 * ({idcontrato}, {idcliente}). Valor, vencimento e link ficam nas regras de aviso.
 */
const BATCH_SIZE = 20;

const BULK_TABLES = ['messaging_bulk_campaigns', 'messaging_bulk_recipients'];

type BulkCampaignRow = {
  id: number;
  messaging_config_id: number;
  message_template: string;
  status: string;
  started_at: Date | string | null;
  interval_seconds: number;
};

type BulkRecipientRow = {
  id: number;
  campaign_id: number;
  contract_id: number;
  client_id: number;
  destination: string;
  client_name: string;
};

@Injectable()
export class MessagingBulkSchedulerService {
  private readonly logger = new Logger(MessagingBulkSchedulerService.name);
  private running = false;

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private messagingSenderService: MessagingSenderService,
  ) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** A cada minuto — processa ate 20 destinatarios por campanha ativa. */
  @Cron('*/1 * * * *')
  async runScheduled(): Promise<void> {
    await this.processCampaigns('cron');
  }

  async processCampaigns(
    trigger = 'manual',
    options?: { slug?: string; campaignId?: number },
  ): Promise<{
    trigger: string;
    providers: number;
    campaignsProcessed: number;
    sent: number;
    failed: number;
    skipped: number;
  }> {
    if (this.running) {
      this.logger.warn('Envio em lote ja em andamento — pulando');
      return {
        trigger,
        providers: 0,
        campaignsProcessed: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
      };
    }

    this.running = true;
    let campaignsProcessed = 0;
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    try {
      this.logger.log(`Envio em lote iniciado (${trigger})`);

      let providers: Array<{ slug: string }>;
      if (options?.slug) {
        providers = [{ slug: options.slug }];
      } else {
        providers = await this.dataSource.query(
          `SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')`,
        );
      }

      for (const provider of providers) {
        const slug = String(provider.slug);
        try {
          if (!(await messagingTablesReady(this.dataSource, slug, BULK_TABLES))) {
            if (options?.slug) {
              this.logger.warn(
                `Envio em lote: slug=${slug} sem tabelas de mensageria (migration v077 nao aplicada)`,
              );
            }
            continue;
          }

          const result = await this.processProvider(slug, options?.campaignId);
          campaignsProcessed += result.campaignsProcessed;
          sent += result.sent;
          failed += result.failed;
          skipped += result.skipped;
        } catch (err: any) {
          this.logger.error(
            `Envio em lote: falha no provedor slug=${slug}: ${err?.message || err}`,
          );
        }
      }

      this.logger.log(
        `Envio em lote concluido (${trigger}): campanhas=${campaignsProcessed} ` +
          `enviadas=${sent} falhas=${failed} skipped=${skipped}`,
      );

      return {
        trigger,
        providers: providers.length,
        campaignsProcessed,
        sent,
        failed,
        skipped,
      };
    } finally {
      this.running = false;
    }
  }

  async processCampaignNow(slug: string, campaignId: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `
      SELECT id, status
      FROM \`${schema}\`.messaging_bulk_campaigns
      WHERE id = ?
      LIMIT 1
    `,
      [campaignId],
    );
    if (!row) {
      throw new NotFoundException('Campanha nao encontrada');
    }
    return this.processCampaigns('manual', { slug, campaignId });
  }

  private async processProvider(
    slug: string,
    campaignId?: number,
  ): Promise<{
    campaignsProcessed: number;
    sent: number;
    failed: number;
    skipped: number;
  }> {
    const campaigns = await this.loadActiveCampaigns(slug, campaignId);
    let campaignsProcessed = 0;
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const campaign of campaigns) {
      const result = await this.processOneCampaign(slug, campaign);
      campaignsProcessed += 1;
      sent += result.sent;
      failed += result.failed;
      skipped += result.skipped;
    }

    return { campaignsProcessed, sent, failed, skipped };
  }

  private async loadActiveCampaigns(
    slug: string,
    campaignId?: number,
  ): Promise<BulkCampaignRow[]> {
    const schema = this.schema(slug);
    const params: any[] = [];
    let idFilter = '';
    if (campaignId) {
      idFilter = ' AND mbc.id = ?';
      params.push(campaignId);
    }

    return this.dataSource.query(
      `
      SELECT mbc.id, mbc.messaging_config_id, mbc.message_template,
             mbc.status, mbc.started_at, mc.interval_seconds
      FROM \`${schema}\`.messaging_bulk_campaigns mbc
      JOIN \`${schema}\`.messaging_configs mc ON mc.id = mbc.messaging_config_id
      WHERE mbc.status IN ('queued', 'processing')
        ${idFilter}
      ORDER BY mbc.id ASC
    `,
      params,
    );
  }

  private async processOneCampaign(
    slug: string,
    campaign: BulkCampaignRow,
  ): Promise<{ sent: number; failed: number; skipped: number }> {
    const schema = this.schema(slug);
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    if (campaign.status === 'queued') {
      await this.dataSource.query(
        `
        UPDATE \`${schema}\`.messaging_bulk_campaigns
        SET status = 'processing',
            started_at = COALESCE(started_at, NOW())
        WHERE id = ?
      `,
        [campaign.id],
      );
    } else if (!campaign.started_at) {
      await this.dataSource.query(
        `
        UPDATE \`${schema}\`.messaging_bulk_campaigns
        SET started_at = NOW()
        WHERE id = ?
      `,
        [campaign.id],
      );
    }

    const recipients: BulkRecipientRow[] = await this.dataSource.query(
      `
      SELECT id, campaign_id, contract_id, client_id, destination, client_name
      FROM \`${schema}\`.messaging_bulk_recipients
      WHERE campaign_id = ? AND status = 'pending'
      ORDER BY id ASC
      LIMIT ?
    `,
      [campaign.id, BATCH_SIZE],
    );

    let hadPreviousSend = false;
    const intervalSeconds = Number(campaign.interval_seconds) || 0;

    for (const recipient of recipients) {
      if (hadPreviousSend && intervalSeconds > 0) {
        await this.sleep(intervalSeconds * 1000);
      }

      const [fresh] = await this.dataSource.query(
        `
        SELECT status
        FROM \`${schema}\`.messaging_bulk_campaigns
        WHERE id = ?
        LIMIT 1
      `,
        [campaign.id],
      );

      if (fresh?.status === 'cancelled') {
        const cancelResult = await this.skipRemainingOnCancel(slug, campaign.id);
        skipped += cancelResult;
        return { sent, failed, skipped };
      }

      /**
       * Lote nao tem fatura: preenche nome e ids.
       * Valor, vencimento e link ficam nas regras de aviso.
       */
      const names = splitClientName(recipient.client_name || '');
      const message = fillMessageTemplate(campaign.message_template, {
        ...names,
        idcontrato: String(recipient.contract_id ?? ''),
        contrato_id: String(recipient.contract_id ?? ''),
        idcliente: String(recipient.client_id ?? ''),
      });

      try {
        const result = await this.messagingSenderService.sendMessage(
          slug,
          campaign.messaging_config_id,
          {
            to: recipient.destination,
            message,
            contractId: recipient.contract_id,
            clientId: recipient.client_id,
            purpose: 'bulk',
          },
        );

        if (result.success) {
          await this.dataSource.query(
            `
            UPDATE \`${schema}\`.messaging_bulk_recipients
            SET status = 'sent',
                skip_reason = NULL,
                messaging_log_id = ?,
                processed_at = NOW()
            WHERE id = ?
          `,
            [result.logId, recipient.id],
          );
          await this.dataSource.query(
            `
            UPDATE \`${schema}\`.messaging_bulk_campaigns
            SET sent_count = sent_count + 1
            WHERE id = ?
          `,
            [campaign.id],
          );
          sent += 1;
        } else {
          await this.dataSource.query(
            `
            UPDATE \`${schema}\`.messaging_bulk_recipients
            SET status = 'failed',
                skip_reason = NULL,
                messaging_log_id = ?,
                processed_at = NOW()
            WHERE id = ?
          `,
            [result.logId, recipient.id],
          );
          await this.dataSource.query(
            `
            UPDATE \`${schema}\`.messaging_bulk_campaigns
            SET failed_count = failed_count + 1
            WHERE id = ?
          `,
            [campaign.id],
          );
          failed += 1;
        }

        hadPreviousSend = true;
      } catch (err: any) {
        failed += 1;
        await this.dataSource.query(
          `
          UPDATE \`${schema}\`.messaging_bulk_recipients
          SET status = 'failed',
              skip_reason = NULL,
              processed_at = NOW()
          WHERE id = ?
        `,
          [recipient.id],
        );
        await this.dataSource.query(
          `
          UPDATE \`${schema}\`.messaging_bulk_campaigns
          SET failed_count = failed_count + 1
          WHERE id = ?
        `,
          [campaign.id],
        );
        this.logger.error(
          `${slug}: falha destinatario #${recipient.id} campanha #${campaign.id}: ${err?.message || err}`,
        );
        hadPreviousSend = true;
      }
    }

    const [pendingRow] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS total
      FROM \`${schema}\`.messaging_bulk_recipients
      WHERE campaign_id = ? AND status = 'pending'
    `,
      [campaign.id],
    );

    if (Number(pendingRow?.total ?? 0) === 0) {
      const [statusRow] = await this.dataSource.query(
        `
        SELECT status
        FROM \`${schema}\`.messaging_bulk_campaigns
        WHERE id = ?
        LIMIT 1
      `,
        [campaign.id],
      );
      if (statusRow?.status === 'processing' || statusRow?.status === 'queued') {
        await this.dataSource.query(
          `
          UPDATE \`${schema}\`.messaging_bulk_campaigns
          SET status = 'completed', completed_at = NOW()
          WHERE id = ?
        `,
          [campaign.id],
        );
      }
    }

    return { sent, failed, skipped };
  }

  private async skipRemainingOnCancel(
    slug: string,
    campaignId: number,
  ): Promise<number> {
    const schema = this.schema(slug);
    const result = await this.dataSource.query(
      `
      UPDATE \`${schema}\`.messaging_bulk_recipients
      SET status = 'skipped',
          skip_reason = 'campanha_cancelada',
          processed_at = NOW()
      WHERE campaign_id = ? AND status = 'pending'
    `,
      [campaignId],
    );
    const affected = Number(result?.affectedRows ?? 0);
    if (affected > 0) {
      await this.dataSource.query(
        `
        UPDATE \`${schema}\`.messaging_bulk_campaigns
        SET skipped_count = skipped_count + ?
        WHERE id = ?
      `,
        [affected, campaignId],
      );
    }
    return affected;
  }
}
