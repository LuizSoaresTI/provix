import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface ActivityLogData {
  clientId?: number | string;
  contractId?: number | string;
  application?: string;
  userId?: string;
  userName?: string;
  relatedObject?: string;
  action: string;
  ipAddress?: string;
}

/**
 * activity_logs.created_at e DATETIME preenchido com NOW().
 * O MariaDB de producao esta em UTC, entao o valor gravado e o relogio UTC.
 * A tela mostra America/Fortaleza (UTC-3, sem horario de verao).
 */
const CREATED_AT_BRASILIA =
  "CONCAT(DATE_FORMAT(CONVERT_TZ(created_at, '+00:00', '-03:00'), '%Y-%m-%dT%H:%i:%s'), '-03:00')";

@Injectable()
export class ActivityLogsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private async resolveUserName(slug: string, userId?: string): Promise<string | null> {
    if (!userId) return null;
    const s = this.schema(slug);
    const [user] = await this.dataSource.query(
      `SELECT name FROM \`${s}\`.isp_users WHERE id = ? LIMIT 1`,
      [userId],
    );
    return user?.name || null;
  }

  async findByClient(slug: string, clientId: string, limit = 100, offset = 0) {
    const s = this.schema(slug);
    return this.dataSource.query(
      `SELECT
        id,
        application,
        user_name       AS usuario,
        related_object  AS objeto_relacionado,
        action          AS historico,
        ip_address      AS ip,
        ${CREATED_AT_BRASILIA} AS data_hora
      FROM \`${s}\`.activity_logs
      WHERE client_id = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?`,
      [clientId, limit, offset],
    );
  }

  async log(slug: string, data: ActivityLogData) {
    const s = this.schema(slug);
    let userName = data.userName?.trim() || null;
    if (!userName && data.userId) {
      userName = (await this.resolveUserName(slug, data.userId)) || null;
    }
    if (!userName) userName = 'Sistema';

    await this.dataSource.query(
      `INSERT INTO \`${s}\`.activity_logs
        (client_id, contract_id, application, user_id, user_name,
         related_object, action, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.clientId || null,
        data.contractId || null,
        data.application || 'provix',
        data.userId || null,
        userName,
        data.relatedObject || null,
        data.action,
        data.ipAddress || null,
      ],
    );
  }
}
