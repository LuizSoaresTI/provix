import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard, RequirePermission } from '../../auth/permissions.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { StockLocationsService } from './stock-locations.service';
import { CreateStockLocationDto } from './dto/create-stock-location.dto';
import { UpdateStockLocationDto } from './dto/update-stock-location.dto';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('estoque/locais')
export class StockLocationsController {
  constructor(private readonly service: StockLocationsService) {}

  @Get()
  @RequirePermission('stock', 'view')
  findAll(@ProviderSlug() slug: string) {
    return this.service.findAll(slug);
  }

  @Get(':id')
  @RequirePermission('stock', 'view')
  findOne(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.findOne(slug, id);
  }

  @Post()
  @RequirePermission('stock', 'create')
  create(@ProviderSlug() slug: string, @Body() dto: CreateStockLocationDto) {
    return this.service.create(slug, dto);
  }

  @Patch(':id')
  @RequirePermission('stock', 'edit')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStockLocationDto,
  ) {
    return this.service.update(slug, id, dto);
  }

  @Delete(':id')
  @RequirePermission('stock', 'delete')
  remove(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.remove(slug, id);
  }
}
