import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { SaveNetworkMaintenanceDto } from './dto/save-network-maintenance.dto';
import { NetworkMaintenancesService } from './network-maintenances.service';

@Controller('isp/network-maintenances')
@UseGuards(JwtAuthGuard)
export class NetworkMaintenancesController {
  constructor(private readonly service: NetworkMaintenancesService) {}

  @Get()
  findAll(@ProviderSlug() slug: string) {
    return this.service.findAll(slug);
  }

  @Get('enderecos')
  addressCatalog(@ProviderSlug() slug: string) {
    return this.service.addressCatalog(slug);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(slug, id);
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: SaveNetworkMaintenanceDto, @Req() req: Request) {
    return this.service.create(slug, dto, this.userId(req));
  }

  @Post(':id/resolver')
  resolve(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.resolve(slug, id);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveNetworkMaintenanceDto,
  ) {
    return this.service.update(slug, id, dto);
  }

  @Delete(':id')
  remove(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.remove(slug, id);
  }

  private userId(req: Request) {
    const id = Number((req.user as { id?: number } | undefined)?.id);
    return Number.isInteger(id) && id > 0 ? id : undefined;
  }
}
