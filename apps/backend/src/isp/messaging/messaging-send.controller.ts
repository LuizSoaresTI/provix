import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { SendInvoicePdfDto } from './dto/send-invoice-pdf.dto';
import { MessagingSendInvoiceService } from './messaging-send-invoice.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/messaging')
export class MessagingSendController {
  constructor(
    private readonly messagingSendInvoiceService: MessagingSendInvoiceService,
  ) {}

  @Post('send-invoice-pdf')
  sendInvoicePdf(
    @ProviderSlug() slug: string,
    @Body() dto: SendInvoicePdfDto,
  ) {
    return this.messagingSendInvoiceService.sendInvoicePdf(slug, dto.invoice_id, {
      force: dto.force,
    });
  }
}