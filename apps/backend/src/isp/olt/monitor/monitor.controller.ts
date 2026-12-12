import { Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../../common/decorators/provider-slug.decorator';
import { MonitorService } from './monitor.service';

@Controller('isp/monitoramento')
@UseGuards(JwtAuthGuard)
export class MonitorController {
  constructor(private readonly monitor: MonitorService) {}

  @Get()
  summary(@ProviderSlug() slug: string) {
    return this.monitor.summary(slug);
  }

  @Get('onus')
  onus(
    @ProviderSlug() slug: string,
    @Query('olt_id') oltId?: string,
    @Query('state') state?: string,
  ) {
    const parsed = oltId ? Number(oltId) : undefined;
    return this.monitor.listOnus(slug, parsed && parsed > 0 ? parsed : undefined, state);
  }

  @Get('onus/:id/historico')
  history(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.monitor.history(slug, id);
  }

  @Post('ler')
  pollProvider(@ProviderSlug() slug: string) {
    return this.monitor.pollProviderNow(slug);
  }

  @Post('olts/:id/ler')
  pollOlt(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.monitor.pollOlt(slug, id);
  }
}
