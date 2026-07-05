import { Module } from '@nestjs/common';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { ClientsModule } from '../isp/clients/clients.module';
import { ContractsModule } from '../isp/contracts/contracts.module';
import { InvoicesModule } from '../isp/invoices/invoices.module';
import { GatewaysModule } from '../isp/gateways/gateways.module';
import { OccurrencesModule } from '../isp/occurrences/occurrences.module';
import { PublicClientsController } from './clients/public-clients.controller';
import { PublicContractsController } from './contracts/public-contracts.controller';
import { PublicInvoicesController } from './invoices/public-invoices.controller';
import { PublicOccurrencesController } from './occurrences/public-occurrences.controller';

@Module({
  imports: [
    ApiKeysModule,
    ClientsModule,
    ContractsModule,
    InvoicesModule,
    GatewaysModule,
    OccurrencesModule,
  ],
  controllers: [
    PublicClientsController,
    PublicContractsController,
    PublicInvoicesController,
    PublicOccurrencesController,
  ],
  exports: [ApiKeysModule],
})
export class PublicApiModule {}
