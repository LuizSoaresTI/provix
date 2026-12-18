import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { parseUserAgent } from '../../common/utils/user-agent.util';

const PRESENCE_WINDOW_SECONDS = 90;

type AccessAction = 'login_ok' | 'login_failed' | 'logout';

@Injectable()
export class AccessLogsService {
  private readonly logger = new Logger(AccessLogsService.name);

  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private parseUa(userAgent?: string) {
    if (!userAgent?.trim()) {
      return { device: null, os: null, browser: null };
    }
    const parsed = parseUserAgent(userAgent);
    return { device: parsed.device, os: parsed.os, browser: parsed.browser };
  }

  private async insertAccessLog(
    slug: string,
    data: {
      userId: number;
      userName: string;
      action: AccessAction;
      ip?: string | null;
      userAgent?: string;
    },
  ) {
    const { device, os, browser } = this.parseUa(data.userAgent);
    await this.dataSource.query(
      `INSERT INTO \`${this.schema(slug)}\`.\`access_logs\`
        (user_id, user_name, action, ip, device, os, browser)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        data.userId,
        data.userName,
        data.action,
        data.ip || null,
        device,
        os,
        browser,
      ],
    );
  }

  async recordLogin(
    slug: string,
    userId: number | string,
    userName: string,
    ip?: string | null,
    userAgent?: string,
  ) {
    try {
      await this.insertAccessLog(slug, {
        userId: Number(userId),
        userName,
        action: 'login_ok',
        ip,
        userAgent,
      });

      await this.dataSource.query(
        `INSERT INTO \`${this.schema(slug)}\`.\`user_sessions\`
          (user_id, logged_in_at, last_seen_at, ip)
         VALUES (?, NOW(), NOW(), ?)`,
        [Number(userId), ip || null],
      );
    } catch (error: any) {
      this.logger.warn(`Falha ao registrar login de ${userName}: ${error.message}`);
    }
  }

  async recordLoginFailed(
    slug: string,
    userName: string,
    ip?: string | null,
    userAgent?: string,
    userId?: number | string,
  ) {
    try {
      await this.insertAccessLog(slug, {
        userId: userId != null ? Number(userId) : 0,
        userName,
        action: 'login_failed',
        ip,
        userAgent,
      });
    } catch (error: any) {
      this.logger.warn(`Falha ao registrar login_failed de ${userName}: ${error.message}`);
    }
  }

  async recordLogout(
    slug: string,
    userId: number | string,
    userName: string,
    ip?: string | null,
    userAgent?: string,
  ) {
    try {
      await this.insertAccessLog(slug, {
        userId: Number(userId),
        userName,
        action: 'logout',
        ip,
        userAgent,
      });

      await this.dataSource.query(
        `UPDATE \`${this.schema(slug)}\`.\`user_sessions\`
         SET logged_out_at = NOW()
         WHERE user_id = ? AND logged_out_at IS NULL`,
        [Number(userId)],
      );
    } catch (error: any) {
      this.logger.warn(`Falha ao registrar logout de ${userName}: ${error.message}`);
    }
  }

  async findAll(slug: string, limit = 100) {
    try {
      const rows = await this.dataSource.query(
        `SELECT
          id,
          user_id,
          user_name,
          action,
          ip,
          device,
          os,
          browser,
          created_at
         FROM \`${this.schema(slug)}\`.\`access_logs\`
         ORDER BY created_at DESC
         LIMIT ?`,
        [limit],
      );
      return rows;
    } catch (error: any) {
      this.logger.warn(`Falha ao listar access_logs: ${error.message}`);
      return [];
    }
  }

  async findRecent(slug: string, limit = 10) {
    try {
      const rows = await this.dataSource.query(
        `SELECT
          user_name,
          action,
          created_at
         FROM \`${this.schema(slug)}\`.\`access_logs\`
         ORDER BY created_at DESC
         LIMIT ?`,
        [limit],
      );
      return rows;
    } catch (error: any) {
      this.logger.warn(`Falha ao listar access_logs recentes: ${error.message}`);
      return [];
    }
  }

  async touchPresence(slug: string, userId: number | string) {
    try {
      const schema = this.schema(slug);
      const result = await this.dataSource.query(
        `UPDATE \`${schema}\`.\`user_sessions\`
         SET last_seen_at = NOW()
         WHERE user_id = ? AND logged_out_at IS NULL
         ORDER BY id DESC
         LIMIT 1`,
        [Number(userId)],
      );
      const header = Array.isArray(result) ? result[0] : result;
      const affected = Number(header?.affectedRows || 0);
      if (affected > 0) return;
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`user_sessions\`
          (user_id, logged_in_at, last_seen_at)
         VALUES (?, NOW(), NOW())`,
        [Number(userId)],
      );
    } catch (error: any) {
      this.logger.warn(`Falha ao atualizar presenca de ${userId}: ${error.message}`);
    }
  }

  async findOnlineUsers(slug: string) {
    try {
      const rows = await this.dataSource.query(
        `SELECT DISTINCT user_id
         FROM \`${this.schema(slug)}\`.\`user_sessions\`
         WHERE logged_out_at IS NULL
           AND last_seen_at >= DATE_SUB(NOW(), INTERVAL ${PRESENCE_WINDOW_SECONDS} SECOND)`,
      );
      return rows.map((row: { user_id: number }) => row.user_id);
    } catch (error: any) {
      this.logger.warn(`Falha ao listar usuarios online: ${error.message}`);
      return [];
    }
  }
}
