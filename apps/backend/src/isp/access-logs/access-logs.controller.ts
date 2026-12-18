import { Controller, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { PROVIDER_SLUG_RE } from '../../common/provider-slug';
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

@Controller('isp/access-logs')
@UseGuards(JwtAuthGuard)
export class AccessPresenceController {
  constructor(private readonly accessLogsService: AccessLogsService) {}

  @Post('presence')
  @HttpCode(204)
  touch(@Req() req: Request) {
    const user = req.user as { id?: number | string; providerSlug?: string };
    const slug = String(user?.providerSlug || '');
    if (!PROVIDER_SLUG_RE.test(slug) || user?.id == null) return;
    return this.accessLogsService.touchPresence(slug, user.id);
  }
}
