import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { OccurrencesController } from './occurrences.controller';
import { ClientOccurrencesController } from './client-occurrences.controller';
import { OccurrencesService } from './occurrences.service';
import { OccurrenceServiceOrdersController } from './occurrence-service-orders.controller';
import { OccurrenceServiceOrdersService } from './occurrence-service-orders.service';
import { OsBoardController } from './os-board.controller';
import { ClientsModule } from '../clients/clients.module';

@Module({
  imports: [ClientsModule, AuthModule],
  controllers: [
    OccurrencesController,
    ClientOccurrencesController,
    OccurrenceServiceOrdersController,
    OsBoardController,
  ],
  providers: [OccurrencesService, OccurrenceServiceOrdersService],
  exports: [OccurrencesService, OccurrenceServiceOrdersService],
})
export class OccurrencesModule {}
