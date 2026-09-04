import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { MessagingLogsService } from './messaging-logs.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/messaging/logs')
export class MessagingLogsController {
  constructor(private readonly messagingLogsService: MessagingLogsService) {}

  @Get()
  listLogs(
    @ProviderSlug() slug: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('purpose') purpose?: string,
    @Query('messaging_config_id') messagingConfigId?: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
    @Query('search') search?: string,
  ) {
    return this.messagingLogsService.listLogs(slug, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      status,
      purpose,
      messaging_config_id: messagingConfigId
        ? Number(messagingConfigId)
        : undefined,
      date_from: dateFrom,
      date_to: dateTo,
      search,
    });
  }
}
