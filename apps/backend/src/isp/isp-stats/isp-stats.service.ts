import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class IspStatsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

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
        pendingAmount: metrics.pending_amount,
        overdueAmount: metrics.overdue_amount,
      },
      tickets: { open: metrics.open_occurrences, inProgress: 0 },
    };
  }

  async getDashboardMetrics(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;

    const [row] = await this.dataSource.query(`
      SELECT
        (SELECT COUNT(*) FROM \`${schema}\`.\`clients\` WHERE status != 'cancelled') AS total_clients,
        (SELECT COUNT(*) FROM \`${schema}\`.\`clients\` WHERE status = 'active') AS active_clients,
        (SELECT COUNT(*) FROM \`${schema}\`.\`contracts\` WHERE status = 'active') AS active_contracts,
        (SELECT COUNT(*) FROM \`${schema}\`.\`contracts\`
          WHERE status = 'active' AND due_day = DAY(NOW())) AS contracts_due_today,
        (SELECT COUNT(*) FROM \`${schema}\`.\`invoices\` WHERE status = 'pending') AS pending_invoices,
        (SELECT COALESCE(SUM(total), 0) FROM \`${schema}\`.\`invoices\` WHERE status = 'pending') AS pending_amount,
        (SELECT COUNT(*) FROM \`${schema}\`.\`invoices\` WHERE status = 'overdue') AS overdue_invoices,
        (SELECT COALESCE(SUM(total), 0) FROM \`${schema}\`.\`invoices\` WHERE status = 'overdue') AS overdue_amount,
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
      monthly_revenue: +row.monthly_revenue || 0,
      payments_received: +row.payments_received || 0,
      open_occurrences: +row.open_occurrences || 0,
      occurrences_in_progress: +row.occurrences_in_progress || 0,
      new_clients_month: +row.new_clients_month || 0,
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
        created_at,
        TIMESTAMPDIFF(MINUTE, created_at, NOW()) AS minutes_ago
      FROM \`${schema}\`.\`activity_logs\`
      ORDER BY created_at DESC
      LIMIT ?`,
      [limit],
    );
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
