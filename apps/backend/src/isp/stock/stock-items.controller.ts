import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard, RequirePermission } from '../../auth/permissions.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { StockItemsService } from './stock-items.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('estoque/itens')
export class StockItemsController {
  constructor(private readonly service: StockItemsService) {}

  @Get('tombamento/:codigo')
  @RequirePermission('stock', 'view')
  findByTombamento(
    @ProviderSlug() slug: string,
    @Param('codigo') codigo: string,
  ) {
    return this.service.findByTombamentoCode(slug, codigo);
  }

  @Get(':id/qrcode')
  @RequirePermission('stock', 'view')
  async getQrCode(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const buffer = await this.service.generateQrCodePng(slug, id);
    res.set({
      'Content-Type': 'image/png',
      'Content-Length': buffer.length,
      'Cache-Control': 'private, max-age=3600',
    });
    res.end(buffer);
  }
}
