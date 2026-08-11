import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { PppoeService } from './pppoe.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/clients/:clientId/traffic')
export class ClientTrafficController {
  constructor(private readonly pppoeService: PppoeService) {}

  @Get('statement')
  getStatement(
    @ProviderSlug() slug: string,
    @Param('clientId') clientId: string,
    @Query('contract_id') contractId?: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
    @Query('starttime_only') starttimeOnly?: string,
    @Query('show_offline') showOffline?: string,
  ) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    const parseBool = (v?: string, defaultValue = false) => {
      if (v === undefined || v === null || v === '') return defaultValue;
      return v === '1' || v === 'true' || v === 'yes';
    };

    return this.pppoeService.getTrafficStatement(slug, clientId, {
      contractId: contractId || undefined,
      dateFrom: dateFrom || monthStart.toISOString(),
      dateTo: dateTo || monthEnd.toISOString(),
      starttimeOnly: parseBool(starttimeOnly, true),
      showOffline: parseBool(showOffline, false),
    });
  }
}
