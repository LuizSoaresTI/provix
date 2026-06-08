import { Module } from '@nestjs/common';
import { OccurrencesController } from './occurrences.controller';
import { ClientOccurrencesController } from './client-occurrences.controller';
import { OccurrencesService } from './occurrences.service';
import { OccurrenceServiceOrdersController } from './occurrence-service-orders.controller';
import { OccurrenceServiceOrdersService } from './occurrence-service-orders.service';
import { ClientsModule } from '../clients/clients.module';

@Module({
  imports: [ClientsModule],
  controllers: [OccurrencesController, ClientOccurrencesController, OccurrenceServiceOrdersController],
  providers: [OccurrencesService, OccurrenceServiceOrdersService],
  exports: [OccurrencesService, OccurrenceServiceOrdersService],
})
export class OccurrencesModule {}
