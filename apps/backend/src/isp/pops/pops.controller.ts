import { Controller, Get, Post, Patch, Param, Body, UseGuards } from '@nestjs/common';
import { PopsService } from './pops.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CreatePopDto } from './dto/create-pop.dto';
import { UpdatePopDto } from './dto/update-pop.dto';

@Controller('isp/pops')
@UseGuards(JwtAuthGuard)
export class PopsController {
  constructor(private readonly service: PopsService) {}

  @Get()
  findAll(@ProviderSlug() slug: string) { return this.service.findAll(slug); }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.findOne(slug, id); }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreatePopDto) { return this.service.create(slug, dto); }

  @Patch(':id')
  update(@ProviderSlug() slug: string, @Param('id') id: string, @Body() dto: UpdatePopDto) { return this.service.update(slug, id, dto); }

  @Patch(':id/toggle')
  toggle(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.toggleStatus(slug, id); }
}
