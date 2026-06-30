import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { SaasInternalBillingService } from './saas-internal-billing.service';
import { SaasBillingPdfService } from './saas-billing-pdf.service';
import { SaveSaasBillingConfigDto } from './dto/save-saas-billing-config.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
@Controller('saas')
export class SaasInternalBillingController {
  constructor(
    private readonly service: SaasInternalBillingService,
    private readonly billingPdfService: SaasBillingPdfService,
  ) {}

  @Get('billing-config')
  getConfig() {
    return this.service.getConfig();
  }

  @Post('billing-config')
  saveConfig(@Body() dto: SaveSaasBillingConfigDto) {
    return this.service.saveConfig(dto);
  }

  @Get('invoices/:id/pix')
  generatePix(@Param('id') id: string) {
    return this.service.generatePix(id);
  }

  @Get('invoices/:id/boleto-pdf')
  async generateBoletoPdf(@Param('id') id: string, @Res() res: Response) {
    const { buffer, filename } =
      await this.billingPdfService.generateBoletoPdf(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }
}
