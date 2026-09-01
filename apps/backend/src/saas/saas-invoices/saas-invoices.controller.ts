import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards } from '@nestjs/common';
import { SaasInvoicesService } from './saas-invoices.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { GenerateSaasInvoiceDto } from './dto/generate-saas-invoice.dto';
import { PaySaasInvoiceDto } from './dto/pay-saas-invoice.dto';

@Controller('saas/invoices')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
export class SaasInvoicesController {
  constructor(private readonly service: SaasInvoicesService) {}

  @Get()
  findAll(@Query('providerId') providerId?: string, @Query('status') status?: string, @Query('referenceMonth') referenceMonth?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.service.findAll({ providerId, status, referenceMonth, page: page ? +page : 1, limit: limit ? +limit : 15 });
  }

  @Get('stats')
  getStats() { return this.service.getSaasStats(); }

  @Get(':id')
  findOne(@Param('id') id: string) { return this.service.findOne(id); }

  @Post('generate')
  generate(@Body() dto: GenerateSaasInvoiceDto) { return this.service.generate(dto); }

  @Patch(':id/pay')
  pay(@Param('id') id: string, @Body() dto: PaySaasInvoiceDto) { return this.service.pay(id, dto); }

  @Patch(':id/cancel')
  cancel(@Param('id') id: string) { return this.service.cancel(id); }
}
