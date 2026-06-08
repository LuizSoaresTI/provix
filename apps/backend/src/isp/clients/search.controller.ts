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
    if (!query || query.trim().length < 2) return [];
    return this.clientsService.globalSearch(slug, query.trim());
  }
}
