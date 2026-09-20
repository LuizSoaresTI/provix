import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CreateOltDto } from './dto/create-olt.dto';
import { CreateParksPortProfileDto } from './dto/create-parks-port-profile.dto';
import { UpdateOltDto } from './dto/update-olt.dto';
import { UpdateParksPortProfileDto } from './dto/update-parks-port-profile.dto';
import { OltParksProfilesService } from './olt-parks-profiles.service';
import { OltService } from './olt.service';

@Controller('isp/olts')
@UseGuards(JwtAuthGuard)
export class OltController {
  constructor(
    private readonly oltService: OltService,
    private readonly oltParksProfilesService: OltParksProfilesService,
  ) {}

  @Get()
  findAll(@ProviderSlug() slug: string) {
    return this.oltService.findAll(slug);
  }

  @Patch('parks-profiles/:id')
  updateParksProfile(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateParksPortProfileDto,
  ) {
    return this.oltParksProfilesService.update(slug, id, dto);
  }

  @Delete('parks-profiles/:id')
  removeParksProfile(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.oltParksProfilesService.remove(slug, id);
  }

  @Get(':oltId/parks-profiles')
  listParksProfiles(
    @ProviderSlug() slug: string,
    @Param('oltId', ParseIntPipe) oltId: number,
  ) {
    return this.oltParksProfilesService.list(slug, oltId);
  }

  @Post(':oltId/parks-profiles')
  createParksProfile(
    @ProviderSlug() slug: string,
    @Param('oltId', ParseIntPipe) oltId: number,
    @Body() dto: CreateParksPortProfileDto,
  ) {
    return this.oltParksProfilesService.create(slug, oltId, dto);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.oltService.findOne(slug, id);
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateOltDto) {
    return this.oltService.create(slug, dto);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOltDto,
  ) {
    return this.oltService.update(slug, id, dto);
  }

  @Delete(':id')
  remove(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.oltService.remove(slug, id);
  }

  @Post(':id/test-connection')
  testConnection(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.oltService.testConnection(slug, id);
  }

  @Post(':id/autofind')
  autofind(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.oltService.getAutofindOnus(slug, id);
  }

  @Get(':id/onu-types')
  onuTypes(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.oltService.getOnuTypes(slug, id);
  }

  @Get(':id/pon-onus')
  ponOnus(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Query('slot', ParseIntPipe) slot: number,
    @Query('port', ParseIntPipe) port: number,
  ) {
    return this.oltService.getPonOnus(slug, id, slot, port);
  }

  @Get(':id/provision-context')
  provisionContext(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Query('slot', ParseIntPipe) slot: number,
    @Query('port', ParseIntPipe) port: number,
  ) {
    return this.oltService.getProvisionContext(slug, id, slot, port);
  }
}
