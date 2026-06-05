import { Controller, Get, Post, Patch, Body, Param, ParseIntPipe, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { getClientIp } from '../../common/client-ip';
import { OccurrencesService } from './occurrences.service';
import { CreateOccurrenceDto } from './dto/create-occurrence.dto';
import { UpdateOccurrenceDto } from './dto/update-occurrence.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/contracts/:contractId/occurrences')
export class OccurrencesController {
  constructor(private readonly service: OccurrencesService) {}

  @Get('contract-data')
  getContractData(@ProviderSlug() slug: string, @Param('contractId') contractId: string) {
    return this.service.getContractData(slug, contractId);
  }

  @Get()
  findAll(@ProviderSlug() slug: string, @Param('contractId') contractId: string) {
    return this.service.findAll(slug, contractId);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(slug, id);
  }

  @Post()
  create(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
    @Body() dto: CreateOccurrenceDto,
    @Request() req: any,
  ) {
    return this.service.create(slug, contractId, dto, req.user?.id, getClientIp(req) || undefined);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOccurrenceDto,
  ) {
    return this.service.update(slug, id, dto);
  }
}
