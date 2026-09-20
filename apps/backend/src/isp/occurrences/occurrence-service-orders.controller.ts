import { Controller, Get, Post, Patch, Body, Param, ParseIntPipe, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { getClientIp } from '../../common/client-ip';
import { OccurrenceServiceOrdersService } from './occurrence-service-orders.service';
import { CreateOccurrenceServiceOrderDto } from './dto/create-occurrence-service-order.dto';
import { UpdateOccurrenceServiceOrderDto } from './dto/update-occurrence-service-order.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/occurrences/:occurrenceId/service-orders')
export class OccurrenceServiceOrdersController {
  constructor(private readonly service: OccurrenceServiceOrdersService) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Param('occurrenceId', ParseIntPipe) occurrenceId: number, @Request() req: any) {
    return this.service.findByOccurrence(slug, occurrenceId, req.user);
  }

  @Get(':id/pdf')
  getPdf(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Request() req: any,
  ) {
    return this.service.getOsDataForPdf(slug, id, req.user);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.service.findOne(slug, id, req.user);
  }

  @Post()
  create(
    @ProviderSlug() slug: string,
    @Param('occurrenceId', ParseIntPipe) occurrenceId: number,
    @Body() dto: CreateOccurrenceServiceOrderDto,
    @Request() req: any,
  ) {
    return this.service.create(
      slug,
      occurrenceId,
      dto,
      req.user?.id,
      getClientIp(req) || undefined,
      req.user,
    );
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOccurrenceServiceOrderDto,
    @Request() req: any,
  ) {
    return this.service.update(slug, id, dto, req.user);
  }
}
