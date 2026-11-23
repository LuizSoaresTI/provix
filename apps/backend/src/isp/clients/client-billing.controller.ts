import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { ClientBillingService } from './client-billing.service';
import { CarnePdfService } from '../financial/carne-pdf.service';
import { getClientIp } from '../../common/client-ip';
import { parseFormBoolean } from '../../common/utils/parse-form-boolean';

@UseGuards(JwtAuthGuard)
@Controller('isp/clients/:clientId/billing')
export class ClientBillingController {
  constructor(
    private clientBillingService: ClientBillingService,
    private carnePdfService: CarnePdfService,
  ) {}

  @Get()
  findAll(
    @ProviderSlug() slug: string,
    @Param('clientId') clientId: string,
    @Query('contract_id') contractId?: string,
  ) {
    return this.clientBillingService.findAll(slug, clientId, contractId);
  }

  @Get(':invoiceId')
  findOne(
    @ProviderSlug() slug: string,
    @Param('clientId') clientId: string,
    @Param('invoiceId') invoiceId: string,
  ) {
    return this.clientBillingService.findOne(slug, clientId, invoiceId);
  }

  @Post('pix')
  generatePix(
    @ProviderSlug() slug: string,
    @Body('invoice_id') invoiceId: string | number,
    @Body('gateway') gateway: 'efi' | 'asaas' | 'internal' | 'sicoob' | 'lytex' | 'sicredi',
  ) {
    return this.clientBillingService.generatePix(slug, String(invoiceId), gateway);
  }

  @Post('print-pdf')
  async printSelectedPdf(
    @ProviderSlug() slug: string,
    @Param('clientId') clientId: string,
    @Body('invoice_ids') invoiceIds: number[],
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.carnePdfService.generatePdfForInvoices(
      slug,
      parseInt(clientId, 10),
      Array.isArray(invoiceIds) ? invoiceIds : [],
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Post('boleto')
  generateBoleto(
    @ProviderSlug() slug: string,
    @Body('invoice_id') invoiceId: string,
    @Body('gateway') gateway: 'efi' | 'asaas' | 'internal' | 'sicoob' | 'lytex' | 'sicredi',
    @Request() req: any,
  ) {
    return this.clientBillingService.generateBoleto(slug, invoiceId, gateway, req.user?.role);
  }

  @Post(':invoiceId/hybrid-boleto')
  generateHybridBoleto(
    @ProviderSlug() slug: string,
    @Param('invoiceId') invoiceId: string,
  ) {
    return this.clientBillingService.generateHybridBoleto(slug, invoiceId);
  }

  @Get(':invoiceId/hybrid-boleto-pdf')
  async getHybridBoletoPdf(
    @ProviderSlug() slug: string,
    @Param('invoiceId') invoiceId: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } =
      await this.clientBillingService.generateHybridBoletoPdf(slug, invoiceId);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Get(':invoiceId/receipt')
  getReceipt(
    @ProviderSlug() slug: string,
    @Param('invoiceId') invoiceId: string,
  ) {
    return this.clientBillingService.getReceiptData(slug, invoiceId);
  }

  @Patch(':invoiceId/manual-pay')
  manualPay(
    @ProviderSlug() slug: string,
    @Param('invoiceId') invoiceId: string,
    @Body('paid_at') paidAt: string | undefined,
    @Body('payment_method') paymentMethod: string | undefined,
    @Body('remove_interest') removeInterest: boolean | undefined,
    @Body('split_cash_amount') splitCashAmount: number | string | undefined,
    @Body('split_other_method') splitOtherMethod: string | undefined,
    @Body('split_other_amount') splitOtherAmount: number | string | undefined,
    @Request() req: any,
  ) {
    return this.clientBillingService.manualPay(
      slug,
      invoiceId,
      paidAt,
      req.user?.role,
      req.user?.id,
      getClientIp(req) || undefined,
      paymentMethod,
      parseFormBoolean(removeInterest),
      splitCashAmount,
      splitOtherMethod,
      splitOtherAmount,
    );
  }

  @Patch(':invoiceId/update-due-date')
  updateDueDate(
    @ProviderSlug() slug: string,
    @Param('invoiceId') invoiceId: string,
    @Body('due_date') dueDate: string,
    @Request() req: any,
  ) {
    return this.clientBillingService.updateDueDate(slug, invoiceId, dueDate, req.user?.role);
  }

  @Patch(':invoiceId/cancel')
  cancelTitulo(
    @ProviderSlug() slug: string,
    @Param('invoiceId') invoiceId: string,
    @Body('reason') reason: string,
    @Request() req: any,
  ) {
    return this.clientBillingService.cancelTitulo(
      slug,
      invoiceId,
      reason,
      req.user?.role,
      req.user?.id,
      getClientIp(req) || undefined,
    );
  }

  @Patch(':invoiceId/uncancel')
  uncancelTitulo(
    @ProviderSlug() slug: string,
    @Param('invoiceId') invoiceId: string,
    @Request() req: any,
  ) {
    return this.clientBillingService.uncancelTitulo(
      slug,
      invoiceId,
      req.user?.role,
      req.user?.id,
      getClientIp(req) || undefined,
    );
  }

  @Delete(':invoiceId')
  deleteInvoice(
    @ProviderSlug() slug: string,
    @Param('invoiceId') invoiceId: string,
    @Request() req: any,
  ) {
    return this.clientBillingService.deleteInvoice(slug, invoiceId, req.user?.role);
  }
}
