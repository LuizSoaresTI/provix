import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { AccessLogsService } from './access-logs.service';

@Controller('isp/access-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AccessLogsController {
  constructor(private readonly accessLogsService: AccessLogsService) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Query('limit') limit?: string) {
    return this.accessLogsService.findAll(
      slug,
      limit ? parseInt(limit, 10) : 100,
    );
  }

  @Get('recent')
  findRecent(@ProviderSlug() slug: string, @Query('limit') limit?: string) {
    return this.accessLogsService.findRecent(
      slug,
      limit ? parseInt(limit, 10) : 10,
    );
  }

  @Get('online')
  findOnlineUsers(@ProviderSlug() slug: string) {
    return this.accessLogsService.findOnlineUsers(slug);
  }
}
