import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { PermissionsGuard, RequirePermission } from '../../auth/permissions.guard';
import { IspStatsService } from './isp-stats.service';
import { ReportsService } from '../reports/reports.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';

@Controller('isp/dashboard')
@UseGuards(JwtAuthGuard)
export class DashboardController {
  constructor(
    private readonly service: IspStatsService,
    private readonly reportsService: ReportsService,
  ) {}

  @Get('metrics')
  getMetrics(@ProviderSlug() slug: string) {
    return this.service.getDashboardMetrics(slug);
  }

  @Get('churn')
  @UseGuards(PermissionsGuard)
  @RequirePermission('contracts', 'view')
  churn(@ProviderSlug() slug: string) {
    return this.service.getMonthlyChurn(slug);
  }

  @Get('pre-registrations')
  @UseGuards(PermissionsGuard)
  @RequirePermission('clients', 'view')
  preRegistrations(@ProviderSlug() slug: string) {
    return this.service.getPreRegistrationCounts(slug);
  }

  @Get('activity')
  getActivity(@ProviderSlug() slug: string, @Query('limit') limit = '5') {
    return this.service.getDashboardActivity(slug, parseInt(limit, 10) || 5);
  }

  @Get('recent-clients')
  getRecentClients(@ProviderSlug() slug: string, @Query('limit') limit = '5') {
    return this.service.getRecentClients(slug, parseInt(limit, 10) || 5);
  }

  @Get('nas-connections')
  getNasConnections(@ProviderSlug() slug: string) {
    return this.service.getNasConnections(slug);
  }

  @Get('clientes-sem-fatura')
  getClientesSemFatura(@ProviderSlug() slug: string) {
    return this.reportsService.clientesSemFaturaSummary(slug);
  }
}
