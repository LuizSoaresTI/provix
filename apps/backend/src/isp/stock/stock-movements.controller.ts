import { Body, Controller, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard, RequirePermission } from '../../auth/permissions.guard';
import { assertStockItemActionPermission } from '../../auth/stock-action-permissions.util';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { StockMovementsService } from './stock-movements.service';
import { ContractStockService } from './contract-stock.service';
import { StockEntradaDto } from './dto/stock-entrada.dto';
import { StockAcaoDto } from './dto/stock-acao.dto';
import { StockRemoverContratoDto } from './dto/stock-remover-contrato.dto';
import { StockItemAction } from './stock-item-actions.constants';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('estoque/movimentacoes')
export class StockMovementsController {
  constructor(
    private readonly service: StockMovementsService,
    private readonly contractStockService: ContractStockService,
  ) {}

  @Post('entrada')
  @RequirePermission('stock', 'create')
  registrarEntrada(
    @ProviderSlug() slug: string,
    @Body() dto: StockEntradaDto,
    @Request() req: { user?: { id?: number } },
  ) {
    return this.service.registrarEntrada(slug, dto, req.user?.id);
  }

  @Post('acao')
  executarAcao(
    @ProviderSlug() slug: string,
    @Body() dto: StockAcaoDto,
    @Request() req: { user?: { id?: number; permissions?: Record<string, unknown> } },
  ) {
    assertStockItemActionPermission(
      req.user?.permissions,
      dto.action as StockItemAction,
    );
    return this.service.executarAcao(slug, dto, req.user?.id);
  }

  @Post('remover-contrato')
  @RequirePermission('stock', 'edit')
  removerDoContrato(
    @ProviderSlug() slug: string,
    @Body() dto: StockRemoverContratoDto,
    @Request() req: { user?: { id?: number } },
  ) {
    return this.contractStockService.removerDoContrato(slug, dto, req.user?.id);
  }
}
