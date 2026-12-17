import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { readMonthlyChurn } from './monthly-churn';
import { RADIUS_ACCT_NOT_STALE_SQL } from '../radius/huawei-vsa.util';

@Injectable()
export class IspStatsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  getMonthlyChurn(slug: string) {
    return readMonthlyChurn(this.dataSource, slug);
  }

  async getPreRegistrationCounts(slug: string) {
    const [row] = await this.dataSource.query(`
      SELECT COUNT(*) AS total, COUNT(CASE WHEN status = 'approved' THEN 1 END) AS approved,
             COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending,
             COUNT(CASE WHEN status = 'rejected' THEN 1 END) AS rejected
      FROM \`provix_isp_${slug}\`.client_pre_registrations
    `);
    return {
      total: Number(row.total),
      approved: Number(row.approved),
      pending: Number(row.pending),
      rejected: Number(row.rejected),
    };
  }

  async getDashboardStats(providerSlug: string) {
    const metrics = await this.getDashboardMetrics(providerSlug);
    return {
      clients: {
        total: metrics.total_clients,
        active: metrics.active_clients,
        inactive: 0,
        suspended: 0,
      },
      contracts: {
        total: metrics.active_contracts,
        active: metrics.active_contracts,
        suspended: 0,
        cancelled: 0,
      },
      invoices: {
        pending: metrics.pending_invoices,
        overdue: metrics.overdue_invoices,
        cancelled: metrics.cancelled_invoices,
        pendingAmount: metrics.pending_amount,
        overdueAmount: metrics.overdue_amount,
        cancelledAmount: metrics.cancelled_amount,
      },
      tickets: { open: metrics.open_occurrences, inProgress: 0 },
    };
  }

  async getDashboardMetrics(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;

    const [row] = await this.dataSource.query(`
      SELECT
        DAY(NOW()) AS current_day,
        MONTH(NOW()) AS current_month,
        YEAR(NOW()) AS current_year,
        (SELECT COUNT(*) FROM \`${schema}\`.\`clients\` WHERE status != 'cancelled') AS total_clients,
        (SELECT COUNT(*) FROM \`${schema}\`.\`clients\` WHERE status = 'active') AS active_clients,
        (SELECT COUNT(*) FROM \`${schema}\`.\`contracts\` WHERE status = 'active') AS active_contracts,
        (SELECT COUNT(*) FROM \`${schema}\`.\`contracts\`
          WHERE status = 'active' AND due_day = DAY(NOW())) AS contracts_due_today,
        (SELECT COUNT(*) FROM \`${schema}\`.\`invoices\` WHERE status = 'pending') AS pending_invoices,
        (SELECT COALESCE(SUM(total), 0) FROM \`${schema}\`.\`invoices\` WHERE status = 'pending') AS pending_amount,
        (SELECT COUNT(*) FROM \`${schema}\`.\`invoices\` WHERE status = 'overdue') AS overdue_invoices,
        (SELECT COALESCE(SUM(total), 0) FROM \`${schema}\`.\`invoices\` WHERE status = 'overdue') AS overdue_amount,
        (SELECT COUNT(*) FROM \`${schema}\`.\`invoices\` WHERE status = 'cancelled') AS cancelled_invoices,
        (SELECT COALESCE(SUM(total), 0) FROM \`${schema}\`.\`invoices\` WHERE status = 'cancelled') AS cancelled_amount,
        (SELECT COALESCE(SUM(total), 0) FROM \`${schema}\`.\`invoices\`
          WHERE status = 'paid' AND paid_at IS NOT NULL
            AND MONTH(paid_at) = MONTH(NOW()) AND YEAR(paid_at) = YEAR(NOW())) AS monthly_revenue,
        (SELECT COUNT(*) FROM \`${schema}\`.\`invoices\`
          WHERE status = 'paid' AND paid_at IS NOT NULL
            AND MONTH(paid_at) = MONTH(NOW()) AND YEAR(paid_at) = YEAR(NOW())) AS payments_received,
        (SELECT COUNT(*) FROM \`${schema}\`.\`occurrences\` WHERE status IN ('open','in_progress')) AS open_occurrences,
        (SELECT COUNT(*) FROM \`${schema}\`.\`occurrences\` WHERE status = 'in_progress') AS occurrences_in_progress,
        (SELECT COUNT(*) FROM \`${schema}\`.\`clients\`
          WHERE status != 'cancelled'
            AND MONTH(created_at) = MONTH(NOW()) AND YEAR(created_at) = YEAR(NOW())) AS new_clients_month
    `);

    const dailyRows: Array<{
      day: number | string;
      date: string;
      total: number | string;
      count: number | string;
    }> = await this.dataSource.query(`
      SELECT
        DAY(paid_at) AS day,
        DATE_FORMAT(paid_at, '%Y-%m-%d') AS date,
        COALESCE(SUM(total), 0) AS total,
        COUNT(*) AS count
      FROM \`${schema}\`.\`invoices\`
      WHERE status = 'paid'
        AND paid_at IS NOT NULL
        AND MONTH(paid_at) = MONTH(NOW())
        AND YEAR(paid_at) = YEAR(NOW())
      GROUP BY DAY(paid_at), DATE_FORMAT(paid_at, '%Y-%m-%d')
      ORDER BY day ASC
    `);

    const currentDay = +row.current_day || new Date().getDate();
    const currentMonth = +row.current_month || new Date().getMonth() + 1;
    const currentYear = +row.current_year || new Date().getFullYear();
    const byDay = new Map<number, { total: number; count: number; date: string }>();
    let maxRowDay = 0;

    for (const item of dailyRows) {
      const day = +item.day || 0;
      if (day <= 0) continue;
      if (day > maxRowDay) maxRowDay = day;
      byDay.set(day, {
        total: +item.total || 0,
        count: +item.count || 0,
        date: String(item.date),
      });
    }

    const lastDay = Math.max(currentDay, maxRowDay, 1);
    const monthPadded = String(currentMonth).padStart(2, '0');
    const dailyRevenue = Array.from({ length: lastDay }, (_, index) => {
      const day = index + 1;
      const entry = byDay.get(day);
      return {
        day,
        date:
          entry?.date ||
          `${currentYear}-${monthPadded}-${String(day).padStart(2, '0')}`,
        total: entry?.total ?? 0,
        count: entry?.count ?? 0,
      };
    });

    const totalClients = +row.total_clients || 0;
    const activeClients = +row.active_clients || 0;

    return {
      total_clients: totalClients,
      active_clients: activeClients,
      active_clients_pct: totalClients > 0 ? Math.round((activeClients / totalClients) * 100) : 0,
      active_contracts: +row.active_contracts || 0,
      contracts_due_today: +row.contracts_due_today || 0,
      pending_invoices: +row.pending_invoices || 0,
      pending_amount: +row.pending_amount || 0,
      overdue_invoices: +row.overdue_invoices || 0,
      overdue_amount: +row.overdue_amount || 0,
      cancelled_invoices: +row.cancelled_invoices || 0,
      cancelled_amount: +row.cancelled_amount || 0,
      monthly_revenue: +row.monthly_revenue || 0,
      payments_received: +row.payments_received || 0,
      open_occurrences: +row.open_occurrences || 0,
      occurrences_in_progress: +row.occurrences_in_progress || 0,
      new_clients_month: +row.new_clients_month || 0,
      daily_revenue: dailyRevenue,
    };
  }

  async getDashboardActivity(providerSlug: string, limit = 5) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(
      `SELECT
        id,
        user_name,
        related_object,
        action,
        CONCAT(DATE_FORMAT(CONVERT_TZ(created_at, '+00:00', '-03:00'), '%Y-%m-%dT%H:%i:%s'), '-03:00') AS created_at,
        TIMESTAMPDIFF(MINUTE, created_at, NOW()) AS minutes_ago
      FROM \`${schema}\`.\`activity_logs\`
      ORDER BY created_at DESC
      LIMIT ?`,
      [limit],
    );
  }

  async getNasConnections(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    const rows = await this.dataSource.query(
      `
      SELECT
        n.id AS nas_id,
        n.name AS nas_name,
        COUNT(DISTINCT CASE
          WHEN ct.status = 'active'
            AND ct.pppoe_username IS NOT NULL
            AND TRIM(ct.pppoe_username) != ''
          THEN ct.id
        END) AS total_active,
        COUNT(DISTINCT CASE
          WHEN ct.status = 'active'
            AND ct.pppoe_username IS NOT NULL
            AND TRIM(ct.pppoe_username) != ''
            AND (
              (n.type = 'radius_nas' AND ra.username IS NOT NULL)
              OR (IFNULL(n.type, '') <> 'radius_nas' AND ps_open.id IS NOT NULL)
            )
          THEN ct.id
        END) AS online,
        COUNT(DISTINCT CASE WHEN ct.status = 'suspended' THEN ct.id END) AS suspended,
        COUNT(DISTINCT CASE WHEN ct.status = 'cancelled' THEN ct.id END) AS cancelled
      FROM \`${schema}\`.\`nas\` n
      LEFT JOIN \`${schema}\`.\`contracts\` ct
        ON ct.nas_id = n.id
        AND ct.status IN ('active', 'suspended', 'cancelled')
      LEFT JOIN \`${schema}\`.\`pppoe_sessions\` ps_open
        ON ps_open.contract_id = ct.id
        AND ps_open.disconnected_at IS NULL
      LEFT JOIN (
        SELECT username
        FROM \`provix_radius\`.\`radacct\`
        WHERE provider_slug = ?
          AND acctstoptime IS NULL
          AND ${RADIUS_ACCT_NOT_STALE_SQL}
        GROUP BY username
      ) ra
        ON n.type = 'radius_nas'
        AND ra.username COLLATE utf8mb4_unicode_ci = TRIM(ct.pppoe_username) COLLATE utf8mb4_unicode_ci
      WHERE n.is_active = 1
      GROUP BY n.id, n.name
      ORDER BY n.name ASC
    `,
      [providerSlug],
    );

    const nas = rows.map((row: Record<string, unknown>) => {
      const totalActive = Number(row.total_active) || 0;
      const online = Number(row.online) || 0;
      const suspended = Number(row.suspended) || 0;
      const cancelled = Number(row.cancelled) || 0;
      return {
        nas_id: Number(row.nas_id),
        nas_name: String(row.nas_name || ''),
        total_active: totalActive,
        online,
        offline: Math.max(0, totalActive - online),
        suspended,
        cancelled,
      };
    });

    const totals = nas.reduce(
      (acc, item) => ({
        total_active: acc.total_active + item.total_active,
        online: acc.online + item.online,
        offline: acc.offline + item.offline,
        suspended: acc.suspended + item.suspended,
        cancelled: acc.cancelled + item.cancelled,
      }),
      { total_active: 0, online: 0, offline: 0, suspended: 0, cancelled: 0 },
    );

    return { nas, totals };
  }

  async getRecentClients(providerSlug: string, limit = 5) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(
      `SELECT
        c.id,
        c.name,
        c.status,
        c.created_at,
        (
          SELECT sp.name
          FROM \`${schema}\`.\`contracts\` ct
          LEFT JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
          WHERE ct.client_id = c.id
          ORDER BY ct.created_at DESC
          LIMIT 1
        ) AS plan_name
      FROM \`${schema}\`.\`clients\` c
      WHERE c.status != 'cancelled'
      ORDER BY c.created_at DESC
      LIMIT ?`,
      [limit],
    );
  }
}
