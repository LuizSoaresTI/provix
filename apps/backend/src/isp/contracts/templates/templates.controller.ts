import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../../common/decorators/provider-slug.decorator';
import { TemplatesService } from './templates.service';

@UseGuards(JwtAuthGuard)
@Controller('isp')
export class TemplatesController {
  constructor(private readonly templatesService: TemplatesService) {}

  @Get('plans/:planId/template')
  getTemplate(@ProviderSlug() slug: string, @Param('planId') planId: string) {
    return this.templatesService.getTemplate(slug, planId);
  }

  @Post('plans/:planId/template')
  saveTemplate(
    @ProviderSlug() slug: string,
    @Param('planId') planId: string,
    @Body('template') template: string,
  ) {
    return this.templatesService.saveTemplate(slug, planId, template || '');
  }

  @Get('contracts/:contractId/contract-html')
  async getHtml(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
  ) {
    const html = await this.templatesService.generateHtml(slug, contractId);
    return { html };
  }

  @Get('contracts/:contractId/contract-pdf')
  async getPdf(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
    @Res() res: Response,
  ) {
    const pdf = await this.templatesService.generatePdf(slug, contractId);
    const shortId = contractId.slice(0, 8).toUpperCase();

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="contrato-${shortId}.pdf"`,
      'Content-Length': pdf.length,
    });

    res.end(pdf);
  }
}
