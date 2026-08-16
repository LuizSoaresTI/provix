import { Controller, Get, Post, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { PppoeService } from './pppoe.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/contracts/:contractId/pppoe')
export class PppoeController {
  constructor(private readonly pppoeService: PppoeService) {}

  @Get('session')
  getActiveSession(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
  ) {
    return this.pppoeService.getActiveSession(slug, contractId);
  }

  @Get('history')
  getHistory(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
    @Query('limit') limit?: string,
  ) {
    return this.pppoeService.getSessionHistory(
      slug,
      contractId,
      limit ? parseInt(limit, 10) : 50,
    );
  }

  @Post('sync-logs')
  syncLogs(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
  ) {
    return this.pppoeService.syncLogs(slug, contractId);
  }

  @Get('radius-logs')
  getRadiusLogs(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
    @Query('limit') limit?: string,
  ) {
    return this.pppoeService.getRadiusLogs(
      slug,
      contractId,
      limit ? parseInt(limit, 10) : 100,
    );
  }

  @Post('unbind-mac')
  unbindMac(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
  ) {
    return this.pppoeService.unbindRadiusMac(slug, contractId);
  }
}
