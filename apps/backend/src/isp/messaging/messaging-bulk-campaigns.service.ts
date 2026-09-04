import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateBulkCampaignDto } from './dto/create-bulk-campaign.dto';
import { PreviewBulkCampaignDto } from './dto/preview-bulk-campaign.dto';

export type BulkEligibleContract = {
  contract_id: number;
  client_id: number;
  client_name: string;
  phone: string | null;
  whatsapp: string | null;
};

@Injectable()
export class MessagingBulkCampaignsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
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

  resolveDestination(row: {
    phone?: string | null;
    whatsapp?: string | null;
  }): string | null {
    const phone = String(row.phone ?? '').trim();
    if (phone) {
      return phone;
    }
    const whatsapp = String(row.whatsapp ?? '').trim();
    return whatsapp || null;
  }

  async findEligibleContracts(
    slug: string,
    contractStatusesCsv: string,
    popIdsCsv?: string | null,
  ): Promise<BulkEligibleContract[]> {
    const statuses = this.parseCsv(contractStatusesCsv);
    if (!statuses.length) {
      return [];
    }

    const statusPlaceholders = statuses.map(() => '?').join(', ');
    const params: any[] = [...statuses];

    let popFilter = '';
    const popIds = this.parseCsv(popIdsCsv);
    if (popIds.length) {
      popFilter = ` AND c.pop_id IN (${popIds.map(() => '?').join(', ')})`;
      params.push(...popIds);
    }

    return this.dataSource.query(
      `
      SELECT
        c.id AS contract_id,
        c.client_id,
        cl.name AS client_name,
        cl.phone,
        cl.whatsapp
      FROM \`${this.schema(slug)}\`.contracts c
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = c.client_id
      WHERE c.status IN (${statusPlaceholders})
        AND (c.messaging_disabled = 0 OR c.messaging_disabled IS NULL)
        ${popFilter}
      ORDER BY c.id ASC
    `,
      params,
    );
  }

  async preview(slug: string, dto: PreviewBulkCampaignDto) {
    const rows = await this.findEligibleContracts(
      slug,
      dto.contract_statuses,
      dto.pop_ids,
    );

    let withPhone = 0;
    let withoutPhone = 0;
    const sample: Array<{
      client_name: string;
      phone: string | null;
      contract_id: number;
    }> = [];

    for (const row of rows) {
      const dest = this.resolveDestination(row);
      if (dest) {
        withPhone += 1;
      } else {
        withoutPhone += 1;
      }
      if (sample.length < 10) {
        sample.push({
          client_name: row.client_name || '',
          phone: dest,
          contract_id: Number(row.contract_id),
        });
      }
    }

    return {
      total: rows.length,
      withPhone,
      withoutPhone,
      sample,
    };
  }

  async create(
    slug: string,
    dto: CreateBulkCampaignDto,
    createdBy?: { id?: number; name?: string },
  ) {
    const schema = this.schema(slug);

    const [config] = await this.dataSource.query(
      `
      SELECT id
      FROM \`${schema}\`.messaging_configs
      WHERE id = ? AND active = 1 AND deleted_at IS NULL
      LIMIT 1
    `,
      [dto.messaging_config_id],
    );
    if (!config) {
      throw new BadRequestException(
        'Configuracao de mensageria nao encontrada ou inativa',
      );
    }

    const rows = await this.findEligibleContracts(
      slug,
      dto.contract_statuses,
      dto.pop_ids,
    );

    const insertResult = await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.messaging_bulk_campaigns
        (messaging_config_id, description, message_template, contract_statuses,
         pop_ids, status, total_recipients, sent_count, failed_count, skipped_count,
         created_by_id, created_by_name)
      VALUES (?, ?, ?, ?, ?, 'queued', 0, 0, 0, 0, ?, ?)
    `,
      [
        dto.messaging_config_id,
        dto.description.trim(),
        dto.message_template,
        dto.contract_statuses.trim(),
        dto.pop_ids?.trim() || null,
        createdBy?.id ?? null,
        createdBy?.name ?? null,
      ],
    );
    const campaignId = Number(insertResult.insertId);

    let pending = 0;
    let skipped = 0;

    for (const row of rows) {
      const dest = this.resolveDestination(row);
      if (dest) {
        await this.dataSource.query(
          `
          INSERT INTO \`${schema}\`.messaging_bulk_recipients
            (campaign_id, contract_id, client_id, destination, client_name, status)
          VALUES (?, ?, ?, ?, ?, 'pending')
        `,
          [
            campaignId,
            row.contract_id,
            row.client_id,
            dest.slice(0, 20),
            String(row.client_name || '').slice(0, 150),
          ],
        );
        pending += 1;
      } else {
        await this.dataSource.query(
          `
          INSERT INTO \`${schema}\`.messaging_bulk_recipients
            (campaign_id, contract_id, client_id, destination, client_name,
             status, skip_reason, processed_at)
          VALUES (?, ?, ?, '', ?, 'skipped', 'sem_telefone', NOW())
        `,
          [
            campaignId,
            row.contract_id,
            row.client_id,
            String(row.client_name || '').slice(0, 150),
          ],
        );
        skipped += 1;
      }
    }

    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.messaging_bulk_campaigns
      SET total_recipients = ?, skipped_count = ?
      WHERE id = ?
    `,
      [rows.length, skipped, campaignId],
    );

    return this.getCampaign(slug, campaignId, {
      pending_count: pending,
      skipped_on_create: skipped,
    });
  }

  async listCampaigns(slug: string, page = 1, limit = 20) {
    const schema = this.schema(slug);
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const offset = (safePage - 1) * safeLimit;

    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM \`${schema}\`.messaging_bulk_campaigns`,
    );
    const items = await this.dataSource.query(
      `
      SELECT id, messaging_config_id, description, message_template,
             contract_statuses, pop_ids, status, total_recipients,
             sent_count, failed_count, skipped_count,
             created_by_id, created_by_name, created_at,
             started_at, completed_at, cancelled_at
      FROM \`${schema}\`.messaging_bulk_campaigns
      ORDER BY id DESC
      LIMIT ? OFFSET ?
    `,
      [safeLimit, offset],
    );

    return {
      items,
      total: Number(countRow?.total ?? 0),
      page: safePage,
      limit: safeLimit,
    };
  }

  async getCampaign(
    slug: string,
    id: number,
    extra?: Record<string, any>,
    recipientsPage = 1,
    recipientsLimit = 50,
  ) {
    const schema = this.schema(slug);
    const [campaign] = await this.dataSource.query(
      `
      SELECT id, messaging_config_id, description, message_template,
             contract_statuses, pop_ids, status, total_recipients,
             sent_count, failed_count, skipped_count,
             created_by_id, created_by_name, created_at,
             started_at, completed_at, cancelled_at
      FROM \`${schema}\`.messaging_bulk_campaigns
      WHERE id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!campaign) {
      throw new NotFoundException('Campanha nao encontrada');
    }

    const safePage = Math.max(1, Number(recipientsPage) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(recipientsLimit) || 50));
    const offset = (safePage - 1) * safeLimit;

    const [countRow] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS total
      FROM \`${schema}\`.messaging_bulk_recipients
      WHERE campaign_id = ?
    `,
      [id],
    );

    const recipients = await this.dataSource.query(
      `
      SELECT id, campaign_id, contract_id, client_id, destination, client_name,
             status, skip_reason, messaging_log_id, created_at, processed_at
      FROM \`${schema}\`.messaging_bulk_recipients
      WHERE campaign_id = ?
      ORDER BY id ASC
      LIMIT ? OFFSET ?
    `,
      [id, safeLimit, offset],
    );

    const [pendingRow] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS total
      FROM \`${schema}\`.messaging_bulk_recipients
      WHERE campaign_id = ? AND status = 'pending'
    `,
      [id],
    );

    return {
      ...campaign,
      pending_count:
        extra?.pending_count !== undefined
          ? extra.pending_count
          : Number(pendingRow?.total ?? 0),
      skipped_on_create: extra?.skipped_on_create,
      recipients: {
        items: recipients,
        total: Number(countRow?.total ?? 0),
        page: safePage,
        limit: safeLimit,
      },
    };
  }

  async cancel(slug: string, id: number) {
    const schema = this.schema(slug);
    const [campaign] = await this.dataSource.query(
      `
      SELECT id, status
      FROM \`${schema}\`.messaging_bulk_campaigns
      WHERE id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!campaign) {
      throw new NotFoundException('Campanha nao encontrada');
    }
    if (campaign.status !== 'queued' && campaign.status !== 'processing') {
      throw new BadRequestException(
        'So e possivel cancelar campanhas queued ou processing',
      );
    }

    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.messaging_bulk_campaigns
      SET status = 'cancelled', cancelled_at = NOW()
      WHERE id = ?
    `,
      [id],
    );

    const skipResult = await this.dataSource.query(
      `
      UPDATE \`${schema}\`.messaging_bulk_recipients
      SET status = 'skipped',
          skip_reason = 'campanha_cancelada',
          processed_at = NOW()
      WHERE campaign_id = ? AND status = 'pending'
    `,
      [id],
    );
    const skippedNow = Number(skipResult?.affectedRows ?? 0);
    if (skippedNow > 0) {
      await this.dataSource.query(
        `
        UPDATE \`${schema}\`.messaging_bulk_campaigns
        SET skipped_count = skipped_count + ?
        WHERE id = ?
      `,
        [skippedNow, id],
      );
    }

    return this.getCampaign(slug, id);
  }
}
