import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { parseUserAgent } from '../../common/utils/user-agent.util';

type AccessAction = 'login_ok' | 'login_failed' | 'logout';

@Injectable()
export class AccessLogsService {
  private readonly logger = new Logger(AccessLogsService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private config: ConfigService,
  ) {}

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
          (user_id, logged_in_at, ip)
         VALUES (?, NOW(), ?)`,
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

  async findOnlineUsers(slug: string) {
    try {
      const windowSeconds = sessionWindowSeconds(this.config.get<string>('JWT_EXPIRES_IN'));
      const rows = await this.dataSource.query(
        `SELECT DISTINCT user_id
         FROM \`${this.schema(slug)}\`.\`user_sessions\`
         WHERE logged_out_at IS NULL
           AND logged_in_at >= DATE_SUB(NOW(), INTERVAL ${windowSeconds} SECOND)`,
      );
      return rows.map((row: { user_id: number }) => row.user_id);
    } catch (error: any) {
      this.logger.warn(`Falha ao listar usuarios online: ${error.message}`);
      return [];
    }
  }
}

function sessionWindowSeconds(raw: string | undefined): number {
  const value = String(raw || '8h').trim();
  const match = /^(\d+)\s*([smhd])?$/i.exec(value);
  if (!match) return 8 * 3600;
  const amount = Number(match[1]);
  const unit = (match[2] || 's').toLowerCase();
  const factor = unit === 'd' ? 86400 : unit === 'h' ? 3600 : unit === 'm' ? 60 : 1;
  return Math.max(amount * factor, 60);
}
