import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../../common/decorators/provider-slug.decorator';
import { ActivityLogsService } from './activity-logs.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/clients/:clientId/logs')
export class ActivityLogsController {
  constructor(private readonly activityLogsService: ActivityLogsService) {}

  @Get()
  findAll(
    @ProviderSlug() slug: string,
    @Param('clientId') clientId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.activityLogsService.findByClient(
      slug,
      clientId,
      limit ? parseInt(limit, 10) : 100,
      offset ? parseInt(offset, 10) : 0,
    );
  }
}
