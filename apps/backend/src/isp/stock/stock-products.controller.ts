import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard, RequirePermission } from '../../auth/permissions.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { StockProductsService } from './stock-products.service';
import { CreateStockProductDto } from './dto/create-stock-product.dto';
import { UpdateStockProductDto } from './dto/update-stock-product.dto';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('estoque/produtos')
export class StockProductsController {
  constructor(private readonly service: StockProductsService) {}

  @Get()
  @RequirePermission('stock', 'view')
  findAll(
    @ProviderSlug() slug: string,
    @Query('nome') nome?: string,
    @Query('categoria') categoria?: string,
    @Query('ativo') ativo?: string,
  ) {
    return this.service.findAll(slug, { nome, categoria, ativo });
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
  create(@ProviderSlug() slug: string, @Body() dto: CreateStockProductDto) {
    return this.service.create(slug, dto);
  }

  @Patch(':id')
  @RequirePermission('stock', 'edit')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStockProductDto,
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
