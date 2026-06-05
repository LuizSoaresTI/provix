import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class IspStatsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async getDashboardStats(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;

    const [clients] = await this.dataSource.query(`SELECT COUNT(*) as total, SUM(status='active') as active, SUM(status='inactive') as inactive, SUM(status='suspended') as suspended FROM \`${schema}\`.\`clients\``);
    const [contracts] = await this.dataSource.query(`SELECT COUNT(*) as total, SUM(status='active') as active, SUM(status='suspended') as suspended, SUM(status='cancelled') as cancelled FROM \`${schema}\`.\`contracts\``);
    const [invoices] = await this.dataSource.query(`SELECT SUM(status='pending') as pending, SUM(status='overdue') as overdue, COALESCE(SUM(CASE WHEN status='pending' THEN total ELSE 0 END), 0) as pendingAmount, COALESCE(SUM(CASE WHEN status='overdue' THEN total ELSE 0 END), 0) as overdueAmount FROM \`${schema}\`.\`invoices\``);
    const [tickets] = await this.dataSource.query(`SELECT SUM(status='open') as open_count, SUM(status='in_progress') as in_progress FROM \`${schema}\`.\`support_tickets\``);

    return {
      clients: { total: +clients.total || 0, active: +clients.active || 0, inactive: +clients.inactive || 0, suspended: +clients.suspended || 0 },
      contracts: { total: +contracts.total || 0, active: +contracts.active || 0, suspended: +contracts.suspended || 0, cancelled: +contracts.cancelled || 0 },
      invoices: { pending: +invoices.pending || 0, overdue: +invoices.overdue || 0, pendingAmount: +invoices.pendingAmount || 0, overdueAmount: +invoices.overdueAmount || 0 },
      tickets: { open: +tickets.open_count || 0, inProgress: +tickets.in_progress || 0 },
    };
  }
}
