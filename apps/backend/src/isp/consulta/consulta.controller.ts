import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { ConsultaService } from './consulta.service';
import { ConsultaQuery } from './consulta.types';

@Controller('isp/consulta')
@UseGuards(JwtAuthGuard)
export class ConsultaController {
  constructor(private readonly consultaService: ConsultaService) {}

  @Get('nas')
  listNas(@ProviderSlug() slug: string) {
    return this.consultaService.listNas(slug);
  }

  @Get('olt-portas')
  listOltPortas(@ProviderSlug() slug: string, @Query('olt_id') oltId?: string) {
    return this.consultaService.listOltPortas(slug, Number(oltId));
  }

  @Get('pdf')
  async pdf(@ProviderSlug() slug: string, @Query() query: ConsultaQuery, @Res() res: Response) {
    const buffer = await this.consultaService.pdf(slug, query);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="consulta-clientes.pdf"',
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Get()
  search(@ProviderSlug() slug: string, @Query() query: ConsultaQuery) {
    return this.consultaService.search(slug, query);
  }
}
