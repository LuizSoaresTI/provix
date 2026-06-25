import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard, RequirePermission } from '../../auth/permissions.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { StockReportsService } from './stock-reports.service';
import { StockPendingCollectionService } from './stock-pending-collection.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('estoque/relatorios')
export class StockReportsController {
  constructor(
    private readonly service: StockReportsService,
    private readonly pendingCollectionService: StockPendingCollectionService,
  ) {}

  @Get('saldo')
  @RequirePermission('stock', 'view')
  getSaldo(
    @ProviderSlug() slug: string,
    @Query('location_id') locationId?: string,
    @Query('product_id') productId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      return this.service.getSaldoEstoque(slug, {
        location_id: locationId ? parseInt(locationId, 10) : undefined,
        product_id: productId ? parseInt(productId, 10) : undefined,
        page: page ? parseInt(page, 10) : 1,
        limit: limit ? parseInt(limit, 10) : 50,
      });
    } catch {
      throw new BadRequestException('Erro ao gerar relatorio de saldo de estoque');
    }
  }

  @Get('movimentacoes')
  @RequirePermission('stock', 'view')
  getMovimentacoes(
    @ProviderSlug() slug: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
    @Query('movement_type') movementType?: string,
    @Query('product_id') productId?: string,
    @Query('location_id') locationId?: string,
    @Query('contract_id') contractId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      return this.service.getHistoricoMovimentacoes(slug, {
        date_from: dateFrom,
        date_to: dateTo,
        movement_type: movementType,
        product_id: productId ? parseInt(productId, 10) : undefined,
        location_id: locationId ? parseInt(locationId, 10) : undefined,
        contract_id: contractId ? parseInt(contractId, 10) : undefined,
        page: page ? parseInt(page, 10) : 1,
        limit: limit ? parseInt(limit, 10) : 50,
      });
    } catch {
      throw new BadRequestException('Erro ao gerar historico de movimentacoes');
    }
  }

  @Get('pendentes-recolhimento')
  @RequirePermission('stock', 'view')
  getPendentesRecolhimento(
    @ProviderSlug() slug: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('client_id') clientId?: string,
    @Query('contract_id') contractId?: string,
    @Query('sort') sort?: string,
  ) {
    const sortValue =
      sort === 'days_asc' || sort === 'days_desc' ? sort : 'days_desc';
    return this.pendingCollectionService.listPendingCollection(slug, {
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 50,
      client_id: clientId ? parseInt(clientId, 10) : undefined,
      contract_id: contractId ? parseInt(contractId, 10) : undefined,
      sort: sortValue,
    });
  }
}
