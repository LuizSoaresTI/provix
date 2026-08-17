import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { NasService } from './nas.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CreateNasDto } from './dto/create-nas.dto';
import { UpdateNasDto } from './dto/update-nas.dto';

@Controller('isp/nas')
@UseGuards(JwtAuthGuard)
export class NasController {
  constructor(private readonly service: NasService) {}

  @Get()
  findAll(@ProviderSlug() slug: string) { return this.service.findAll(slug); }

  @Get('by-pop/:popId')
  findByPop(@ProviderSlug() slug: string, @Param('popId') popId: string) { return this.service.findByPop(slug, popId); }

  @Get(':id/ip-pool/available')
  ipPoolAvailable(@ProviderSlug() slug: string, @Param('id') id: string) {
    return this.service.getAvailableIps(slug, id);
  }

  @Get(':id/ip-pool')
  ipPoolSummary(@ProviderSlug() slug: string, @Param('id') id: string) {
    return this.service.getIpPoolSummary(slug, id);
  }

  @Get(':id/status')
  status(@ProviderSlug() slug: string, @Param('id') id: string) {
    return this.service.getRadiusNasStatus(slug, id);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.findOne(slug, id); }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateNasDto) { return this.service.create(slug, dto); }

  @Patch(':id')
  update(@ProviderSlug() slug: string, @Param('id') id: string, @Body() dto: UpdateNasDto) { return this.service.update(slug, id, dto); }

  @Delete(':id')
  remove(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.remove(slug, id); }

  @Patch(':id/toggle')
  toggle(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.toggleStatus(slug, id); }

  @Post(':id/test')
  test(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.testConnection(slug, id); }

  @Post(':id/sync-plans')
  syncPlans(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.syncPlans(slug, id); }

  @Post(':id/sync-profiles')
  syncProfiles(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.syncProfiles(slug, id); }

  @Get(':id/sessions')
  sessions(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.getSessions(slug, id); }
}
