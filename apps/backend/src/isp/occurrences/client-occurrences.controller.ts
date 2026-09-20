import { Controller, Get, Param, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { OccurrencesService } from './occurrences.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/clients/:clientId/occurrences')
export class ClientOccurrencesController {
  constructor(private readonly occurrencesService: OccurrencesService) {}

  @Get()
  findByClient(
    @ProviderSlug() slug: string,
    @Param('clientId') clientId: string,
    @Request() req: any,
  ) {
    return this.occurrencesService.findByClient(slug, clientId, req.user);
  }
}
