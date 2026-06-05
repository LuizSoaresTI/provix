import { Controller, Get, UseGuards } from '@nestjs/common';
import { IspStatsService } from './isp-stats.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';

@Controller('isp/stats')
@UseGuards(JwtAuthGuard)
export class IspStatsController {
  constructor(private readonly service: IspStatsService) {}

  @Get()
  getStats(@ProviderSlug() slug: string) {
    return this.service.getDashboardStats(slug);
  }
}
