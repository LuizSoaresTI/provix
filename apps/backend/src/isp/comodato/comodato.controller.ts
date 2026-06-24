import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { ComodatoService } from './comodato.service';
import { UpdateComodatoTemplateDto } from './dto/update-comodato-template.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp')
export class ComodatoController {
  constructor(private readonly comodatoService: ComodatoService) {}

  @Get('comodato-templates')
  findAllTemplates(@ProviderSlug() slug: string) {
    return this.comodatoService.findAllTemplates(slug);
  }

  @Get('comodato-templates/:contractType')
  findTemplateByType(
    @ProviderSlug() slug: string,
    @Param('contractType') contractType: string,
  ) {
    return this.comodatoService.findTemplateByType(slug, contractType);
  }

  @Patch('comodato-templates/:contractType')
  updateTemplate(
    @ProviderSlug() slug: string,
    @Param('contractType') contractType: string,
    @Body() dto: UpdateComodatoTemplateDto,
  ) {
    return this.comodatoService.updateTemplateContent(
      slug,
      contractType,
      dto.template_content,
    );
  }

  @Get('contracts/:contractId/comodato-html')
  async getComodatoHtml(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    const html = await this.comodatoService.generateHtml(slug, contractId);
    return { html };
  }

  @Get('contracts/:contractId/comodato-pdf')
  async getComodatoPdf(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Res() res: Response,
  ) {
    const pdf = await this.comodatoService.generatePdf(slug, contractId);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="termo-comodato-${contractId}.pdf"`,
      'Content-Length': pdf.length,
    });
    res.end(pdf);
  }
}
