import { Controller, Get, Post, Patch, Param, Body, Query, Request, UseGuards, ParseIntPipe } from '@nestjs/common';
import { InvoicesService } from './invoices.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { getClientIp } from '../../common/client-ip';
import { GenerateInvoiceDto } from './dto/generate-invoice.dto';
import { GenerateBatchDto } from './dto/generate-batch.dto';
import { PayInvoiceDto } from './dto/pay-invoice.dto';

@Controller('isp/invoices')
@UseGuards(JwtAuthGuard)
export class InvoicesController {
  constructor(private readonly service: InvoicesService) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Query('status') status?: string, @Query('clientId') clientId?: string, @Query('referenceMonth') referenceMonth?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.service.findAll(slug, { status, clientId, referenceMonth, page: page ? +page : 1, limit: limit ? +limit : 15 });
  }

  @Get('stats')
  getStats(@ProviderSlug() slug: string) { return this.service.getMonthlyStats(slug); }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) { return this.service.findOne(slug, id); }

  @Post('generate')
  generate(@ProviderSlug() slug: string, @Body() dto: GenerateInvoiceDto, @Request() req: any) {
    return this.service.generateInvoice(slug, dto, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Post('generate-batch')
  generateBatch(@ProviderSlug() slug: string, @Body() dto: GenerateBatchDto, @Request() req: any) {
    return this.service.generateBatch(slug, dto, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Patch(':id/pay')
  pay(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number, @Body() dto: PayInvoiceDto, @Request() req: any) {
    return this.service.payInvoice(slug, id, dto, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Patch(':id/cancel')
  cancel(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) { return this.service.cancelInvoice(slug, id); }

  @Patch('update-overdue')
  updateOverdue(@ProviderSlug() slug: string) { return this.service.updateOverdueInvoices(slug); }
}
