import { Module } from '@nestjs/common';
import { OccurrencesController } from './occurrences.controller';
import { OccurrencesService } from './occurrences.service';
import { OccurrenceServiceOrdersController } from './occurrence-service-orders.controller';
import { OccurrenceServiceOrdersService } from './occurrence-service-orders.service';
import { ClientsModule } from '../clients/clients.module';

@Module({
  imports: [ClientsModule],
  controllers: [OccurrencesController, OccurrenceServiceOrdersController],
  providers: [OccurrencesService, OccurrenceServiceOrdersService],
  exports: [OccurrencesService, OccurrenceServiceOrdersService],
})
export class OccurrencesModule {}
