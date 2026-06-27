import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { FinancialService } from './financial.service';

@Controller('isp/financial')
@UseGuards(JwtAuthGuard)
export class FinancialController {
  constructor(private readonly financialService: FinancialService) {}

  @Get('invoices')
  searchInvoices(@ProviderSlug() slug: string, @Query('q') query?: string) {
    return this.financialService.searchInvoices(slug, query);
  }
}
