import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const LOG_STATUSES = ['queued', 'sent', 'failed'] as const;
const LOG_PURPOSES = [
  'billing',
  'manual',
  'bulk',
  'occurrence',
  'password_recovery',
] as const;

export type MessagingLogListFilters = {
  page?: number;
  limit?: number;
  status?: string;
  purpose?: string;
  messaging_config_id?: number;
  date_from?: string;
  date_to?: string;
  search?: string;
};

@Injectable()
export class MessagingLogsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  async listLogs(slug: string, filters: MessagingLogListFilters = {}) {
    const page = Math.max(1, Number(filters.page) || 1);
    const rawLimit = Number(filters.limit) || 20;
    const limit = Math.min(100, Math.max(1, rawLimit));
    const offset = (page - 1) * limit;

    const schema = this.schema(slug);
    const where: string[] = ['1=1'];
    const params: any[] = [];

    if (filters.status) {
      if (!LOG_STATUSES.includes(filters.status as (typeof LOG_STATUSES)[number])) {
        throw new BadRequestException('status invalido');
      }
      where.push('ml.status = ?');
      params.push(filters.status);
    }

    if (filters.purpose) {
      if (!LOG_PURPOSES.includes(filters.purpose as (typeof LOG_PURPOSES)[number])) {
        throw new BadRequestException('purpose invalido');
      }
      where.push('ml.purpose = ?');
      params.push(filters.purpose);
    }

    if (filters.messaging_config_id) {
      where.push('ml.messaging_config_id = ?');
      params.push(filters.messaging_config_id);
    }

    if (filters.date_from) {
      where.push('DATE(ml.created_at) >= ?');
      params.push(filters.date_from);
    }

    if (filters.date_to) {
      where.push('DATE(ml.created_at) <= ?');
      params.push(filters.date_to);
    }

    const search = String(filters.search ?? '').trim();
    if (search) {
      where.push('(ml.destination LIKE ? OR ml.message LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like);
    }

    const whereSql = where.join(' AND ');

    const [countRow] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS total
      FROM \`${schema}\`.messaging_logs ml
      WHERE ${whereSql}
    `,
      params,
    );

    const items = await this.dataSource.query(
      `
      SELECT
        ml.id,
        ml.messaging_config_id,
        ml.alert_rule_id,
        ml.purpose,
        ml.contract_id,
        ml.invoice_id,
        ml.client_id,
        ml.destination,
        ml.message,
        ml.status,
        ml.provider_response,
        DATE_FORMAT(ml.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
        mc.apelido,
        mar.description AS alert_rule_description
      FROM \`${schema}\`.messaging_logs ml
      LEFT JOIN \`${schema}\`.messaging_configs mc ON mc.id = ml.messaging_config_id
      LEFT JOIN \`${schema}\`.messaging_alert_rules mar ON mar.id = ml.alert_rule_id
      WHERE ${whereSql}
      ORDER BY ml.id DESC
      LIMIT ? OFFSET ?
    `,
      [...params, limit, offset],
    );

    return {
      items,
      total: Number(countRow?.total ?? 0),
      page,
      limit,
    };
  }
}
