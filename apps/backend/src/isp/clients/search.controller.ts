import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ClientsService } from './clients.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';

@Controller('isp/search')
@UseGuards(JwtAuthGuard)
export class SearchController {
  constructor(private readonly clientsService: ClientsService) {}

  @Get()
  globalSearch(@ProviderSlug() slug: string, @Query('q') query?: string) {
    if (!query || !query.trim()) return [];
    const q = query.trim().replace(/^#+/, '');
    const isNumeric = /^\d+$/.test(q);
    // ID de contrato/cliente: 1+ digitos; demais termos: minimo 2 caracteres
    if (isNumeric ? q.length < 1 : q.length < 2) return [];
    return this.clientsService.globalSearch(slug, query.trim());
  }
}
