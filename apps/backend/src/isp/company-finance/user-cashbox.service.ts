import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export type ManualPayCashboxInput = {
  userId: string | number;
  userName: string;
  invoiceId: string | number;
  clientId: string | number;
  clientName: string;
  amount: number;
  paymentMethod: string;
  description?: string;
};

@Injectable()
export class UserCashboxService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private toUserId(value: string | number | undefined | null): number | null {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) return null;
    return id;
  }

  hasFinancialAccess(role?: string, permissions?: unknown): boolean {
    if (role === 'admin' || role === 'financial') return true;
    let stored = permissions;
    if (typeof stored === 'string') {
      try {
        stored = JSON.parse(stored);
      } catch {
        stored = null;
      }
    }
    const financial =
      stored && typeof stored === 'object'
        ? (stored as { financial?: { view?: boolean } }).financial
        : undefined;
    return Boolean(financial?.view);
  }

  async ensureForUser(slug: string, userId: string | number, userName?: string) {
    const id = this.toUserId(userId);
    if (!id) return null;

    const schema = this.schema(slug);
    let name = String(userName || '').trim();
    if (!name) {
      const [user] = await this.dataSource.query(
        `SELECT name FROM \`${schema}\`.\`isp_users\` WHERE id = ? LIMIT 1`,
        [id],
      );
      name = user?.name || 'Operador';
    }

    await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.\`fin_user_cashboxes\` (\`user_id\`, \`user_name\`)
      VALUES (?, ?)
      ON DUPLICATE KEY UPDATE \`user_name\` = VALUES(\`user_name\`), \`active\` = 1
      `,
      [id, name],
    );

    const [row] = await this.dataSource.query(
      `SELECT id, user_id, user_name FROM \`${schema}\`.\`fin_user_cashboxes\` WHERE user_id = ? LIMIT 1`,
      [id],
    );
    return row || null;
  }

  async syncEligibleUsers(slug: string) {
    const schema = this.schema(slug);
    const users = await this.dataSource.query(
      `
      SELECT id, name, role, permissions
      FROM \`${schema}\`.\`isp_users\`
      WHERE COALESCE(active, is_active) = 1
      `,
    );

    let created = 0;
    for (const user of users) {
      if (!this.hasFinancialAccess(user.role, user.permissions)) continue;
      const before = await this.dataSource.query(
        `SELECT id FROM \`${schema}\`.\`fin_user_cashboxes\` WHERE user_id = ? LIMIT 1`,
        [user.id],
      );
      await this.ensureForUser(slug, user.id, user.name);
      if (!before.length) created += 1;
    }
    return created;
  }

  async registerManualPay(slug: string, input: ManualPayCashboxInput) {
    const userId = this.toUserId(input.userId);
    if (!userId) return null;

    const cashbox = await this.ensureForUser(slug, userId, input.userName);
    if (!cashbox) return null;

    const schema = this.schema(slug);
    const invoiceId = Number(input.invoiceId);
    const clientId = Number(input.clientId);
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) return null;

    const clientName = String(input.clientName || 'Cliente');
    const description =
      String(input.description || '').trim() ||
      `Baixa manual fatura #${invoiceId} — ${clientName}`;

    await this.dataSource.query(
      `
      INSERT IGNORE INTO \`${schema}\`.\`fin_user_cashbox_entries\`
        (\`cashbox_id\`, \`user_id\`, \`invoice_id\`, \`client_id\`, \`client_name\`,
         \`amount\`, \`payment_method\`, \`description\`)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        cashbox.id,
        userId,
        Number.isInteger(invoiceId) ? invoiceId : null,
        Number.isInteger(clientId) ? clientId : null,
        clientName,
        amount,
        input.paymentMethod,
        description,
      ],
    );

    return cashbox;
  }

  async list(
    slug: string,
    viewer: { id?: string | number; role?: string },
    filters: { dateFrom?: string; dateTo?: string },
  ) {
    await this.syncEligibleUsers(slug);
    const schema = this.schema(slug);
    const viewerId = this.toUserId(viewer.id);
    const isAdmin = viewer.role === 'admin';

    const params: unknown[] = [];
    let dateJoin = '';
    if (filters.dateFrom) {
      dateJoin += ' AND e.created_at >= ?';
      params.push(`${filters.dateFrom} 00:00:00`);
    }
    if (filters.dateTo) {
      dateJoin += ' AND e.created_at <= ?';
      params.push(`${filters.dateTo} 23:59:59`);
    }

    let where = 'WHERE c.active = 1';
    if (!isAdmin) {
      if (!viewerId) throw new ForbiddenException('Caixa do operador nao encontrado');
      where += ' AND c.user_id = ?';
      params.push(viewerId);
    }

    const items = await this.dataSource.query(
      `
      SELECT
        c.id,
        c.user_id,
        c.user_name,
        COUNT(e.id) AS entries_count,
        COALESCE(SUM(e.amount), 0) AS total_amount
      FROM \`${schema}\`.\`fin_user_cashboxes\` c
      LEFT JOIN \`${schema}\`.\`fin_user_cashbox_entries\` e
        ON e.cashbox_id = c.id
        ${dateJoin}
      ${where}
      GROUP BY c.id, c.user_id, c.user_name
      ORDER BY c.user_name ASC
      `,
      params,
    );

    const [company] = await this.dataSource.query(
      `
      SELECT
        COUNT(e.id) AS entries_count,
        COALESCE(SUM(e.amount), 0) AS total_amount
      FROM \`${schema}\`.\`fin_user_cashbox_entries\` e
      WHERE 1 = 1
        ${filters.dateFrom ? 'AND e.created_at >= ?' : ''}
        ${filters.dateTo ? 'AND e.created_at <= ?' : ''}
      `,
      [
        ...(filters.dateFrom ? [`${filters.dateFrom} 00:00:00`] : []),
        ...(filters.dateTo ? [`${filters.dateTo} 23:59:59`] : []),
      ],
    );

    const mine = viewerId
      ? items.find((row: { user_id: number }) => Number(row.user_id) === viewerId) || null
      : null;

    return {
      items: items.map((row: Record<string, unknown>) => ({
        id: +row.id,
        user_id: +row.user_id,
        user_name: String(row.user_name),
        entries_count: +row.entries_count,
        total_amount: +row.total_amount,
      })),
      mine: mine
        ? {
            id: +mine.id,
            user_id: +mine.user_id,
            user_name: String(mine.user_name),
            entries_count: +mine.entries_count,
            total_amount: +mine.total_amount,
          }
        : null,
      company: {
        entries_count: +company.entries_count,
        total_amount: +company.total_amount,
      },
    };
  }

  async getEntries(
    slug: string,
    cashboxId: number,
    viewer: { id?: string | number; role?: string },
    filters: { dateFrom?: string; dateTo?: string },
  ) {
    const schema = this.schema(slug);
    const [cashbox] = await this.dataSource.query(
      `
      SELECT id, user_id, user_name
      FROM \`${schema}\`.\`fin_user_cashboxes\`
      WHERE id = ? AND active = 1
      LIMIT 1
      `,
      [cashboxId],
    );
    if (!cashbox) throw new NotFoundException('Caixa nao encontrado');

    const viewerId = this.toUserId(viewer.id);
    if (viewer.role !== 'admin' && Number(cashbox.user_id) !== viewerId) {
      throw new ForbiddenException('Voce so pode ver o seu caixa');
    }

    const params: unknown[] = [cashboxId];
    let where = 'WHERE e.cashbox_id = ?';
    if (filters.dateFrom) {
      where += ' AND e.created_at >= ?';
      params.push(`${filters.dateFrom} 00:00:00`);
    }
    if (filters.dateTo) {
      where += ' AND e.created_at <= ?';
      params.push(`${filters.dateTo} 23:59:59`);
    }

    const entries = await this.dataSource.query(
      `
      SELECT
        e.id,
        e.invoice_id,
        e.client_id,
        e.client_name,
        e.amount,
        e.payment_method,
        e.description,
        DATE_FORMAT(e.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
      FROM \`${schema}\`.\`fin_user_cashbox_entries\` e
      ${where}
      ORDER BY e.created_at DESC, e.id DESC
      `,
      params,
    );

    const totalAmount = entries.reduce(
      (sum: number, row: { amount: number }) => sum + Number(row.amount),
      0,
    );

    return {
      cashbox: {
        id: +cashbox.id,
        user_id: +cashbox.user_id,
        user_name: String(cashbox.user_name),
        entries_count: entries.length,
        total_amount: totalAmount,
      },
      entries: entries.map((row: Record<string, unknown>) => ({
        id: +row.id,
        invoice_id: row.invoice_id != null ? +row.invoice_id : null,
        client_id: row.client_id != null ? +row.client_id : null,
        client_name: String(row.client_name || ''),
        amount: +row.amount,
        payment_method: String(row.payment_method || ''),
        description: String(row.description || ''),
        created_at: String(row.created_at),
      })),
    };
  }
}
