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
  findAll(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
    @Request() req: any,
  ) {
    return this.service.findAll(slug, contractId, req.user);
  }

  @Get(':id')
  findOne(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Request() req: any,
  ) {
    return this.service.findOne(slug, id, req.user);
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
    @Request() req: any,
  ) {
    return this.service.update(slug, id, dto, req.user);
  }
}
