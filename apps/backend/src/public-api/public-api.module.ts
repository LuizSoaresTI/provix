import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { ClientsModule } from '../isp/clients/clients.module';
import { ContractsModule } from '../isp/contracts/contracts.module';
import { InvoicesModule } from '../isp/invoices/invoices.module';
import { GatewaysModule } from '../isp/gateways/gateways.module';
import { OccurrencesModule } from '../isp/occurrences/occurrences.module';
import { PaymentPromisesModule } from '../isp/payment-promises/payment-promises.module';
import { OltModule } from '../isp/olt/olt.module';
import { PppoeModule } from '../isp/pppoe/pppoe.module';
import { PopsModule } from '../isp/pops/pops.module';
import { CpeManagersModule } from '../isp/cpe-managers/cpe-managers.module';
import { PublicClientsController } from './clients/public-clients.controller';
import { PublicContractsController } from './contracts/public-contracts.controller';
import { PublicInvoicesController } from './invoices/public-invoices.controller';
import { PublicOccurrencesController } from './occurrences/public-occurrences.controller';
import { PublicServiceOrdersController } from './service-orders/public-service-orders.controller';
import { PublicPaymentPromisesController } from './payment-promises/public-payment-promises.controller';
import { PublicFttxController } from './fttx/public-fttx.controller';
import { PublicConnectionController } from './connection/public-connection.controller';
import { PublicLookupController } from './lookup/public-lookup.controller';
import { PublicDocumentsController } from './documents/public-documents.controller';
import { PublicPopsController } from './pops/public-pops.controller';
import { PublicTr069Controller } from './tr069/public-tr069.controller';

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'public-api', ttl: 60000, limit: 60 },
        { name: 'auth', ttl: 60000, limit: 5 },
      ],
      errorMessage: (context) => {
        const url = String(context.switchToHttp().getRequest()?.url || '');
        if (url.includes('/auth/')) {
          return 'Muitas tentativas. Aguarde um minuto e tente novamente.';
        }
        return 'Limite de requisicoes excedido. Tente novamente em instantes.';
      },
    }),
    ApiKeysModule,
    ClientsModule,
    ContractsModule,
    InvoicesModule,
    GatewaysModule,
    OccurrencesModule,
    PaymentPromisesModule,
    OltModule,
    PppoeModule,
    PopsModule,
    CpeManagersModule,
  ],
  controllers: [
    PublicClientsController,
    PublicContractsController,
    PublicInvoicesController,
    PublicOccurrencesController,
    PublicServiceOrdersController,
    PublicPaymentPromisesController,
    PublicFttxController,
    PublicConnectionController,
    PublicLookupController,
    PublicDocumentsController,
    PublicPopsController,
    PublicTr069Controller,
  ],
  exports: [ApiKeysModule],
})
export class PublicApiModule {}
