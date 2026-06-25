import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { StockLocationsController } from './stock-locations.controller';
import { StockProductsController } from './stock-products.controller';
import { StockItemsController } from './stock-items.controller';
import { StockMovementsController } from './stock-movements.controller';
import { StockLocationsService } from './stock-locations.service';
import { StockProductsService } from './stock-products.service';
import { StockItemsService } from './stock-items.service';
import { StockMovementsService } from './stock-movements.service';
import { ContractStockService } from './contract-stock.service';
import { StockReportsController } from './stock-reports.controller';
import { StockReportsService } from './stock-reports.service';
import { StockPendingCollectionService } from './stock-pending-collection.service';

@Module({
  imports: [AuthModule],
  controllers: [
    StockLocationsController,
    StockProductsController,
    StockItemsController,
    StockMovementsController,
    StockReportsController,
  ],
  providers: [
    StockLocationsService,
    StockProductsService,
    StockItemsService,
    StockMovementsService,
    ContractStockService,
    StockReportsService,
    StockPendingCollectionService,
  ],
  exports: [ContractStockService, StockPendingCollectionService],
})
export class StockModule {}
