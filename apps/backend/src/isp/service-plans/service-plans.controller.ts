import { Controller, Get, Post, Patch, Delete, Param, Body, Query, UseGuards, ParseIntPipe } from '@nestjs/common';
import { ServicePlansService } from './service-plans.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CreateServicePlanDto } from './dto/create-service-plan.dto';
import { UpdateServicePlanDto } from './dto/update-service-plan.dto';

@Controller('isp/service-plans')
@UseGuards(JwtAuthGuard)
export class ServicePlansController {
  constructor(private readonly service: ServicePlansService) {}

  @Get()
  findAll(
    @ProviderSlug() slug: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    const showInactive = includeInactive === '1' || includeInactive === 'true';
    return this.service.findAll(slug, showInactive);
  }

  @Get('by-pop/:popId')
  findByPop(
    @ProviderSlug() slug: string,
    @Param('popId', ParseIntPipe) popId: number,
  ) {
    return this.service.findByPop(slug, popId);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) { return this.service.findOne(slug, id); }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateServicePlanDto) { return this.service.create(slug, dto); }

  @Patch(':id')
  update(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateServicePlanDto) { return this.service.update(slug, id, dto); }

  @Patch(':id/toggle')
  toggle(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) { return this.service.toggleStatus(slug, id); }

  @Delete(':id')
  remove(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.remove(slug, id);
  }
}
