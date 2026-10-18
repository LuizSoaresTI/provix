import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { ClientsModule } from '../isp/clients/clients.module';
import { ContractsModule } from '../isp/contracts/contracts.module';
import { InvoicesModule } from '../isp/invoices/invoices.module';
import { GatewaysModule } from '../isp/gateways/gateways.module';
import { OccurrencesModule } from '../isp/occurrences/occurrences.module';
import { PaymentPromisesModule } from '../isp/payment-promises/payment-promises.module';
import { PublicClientsController } from './clients/public-clients.controller';
import { PublicContractsController } from './contracts/public-contracts.controller';
import { PublicInvoicesController } from './invoices/public-invoices.controller';
import { PublicOccurrencesController } from './occurrences/public-occurrences.controller';
import { PublicServiceOrdersController } from './service-orders/public-service-orders.controller';
import { PublicPaymentPromisesController } from './payment-promises/public-payment-promises.controller';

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
  ],
  controllers: [
    PublicClientsController,
    PublicContractsController,
    PublicInvoicesController,
    PublicOccurrencesController,
    PublicServiceOrdersController,
    PublicPaymentPromisesController,
  ],
  exports: [ApiKeysModule],
})
export class PublicApiModule {}
