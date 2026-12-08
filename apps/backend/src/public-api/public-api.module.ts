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
import { NetworkMaintenancesModule } from '../isp/network-maintenances/network-maintenances.module';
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
import { PublicMaintenancesController } from './maintenances/public-maintenances.controller';
import { PublicPreCadastroController } from './pre-registrations/public-pre-registrations.controller';
import { PublicConsultaController } from './consulta/public-consulta.controller';
import { PreRegistrationsModule } from '../isp/pre-registrations/pre-registrations.module';
import { ConsultaModule } from '../isp/consulta/consulta.module';
import {
  PUBLIC_API_IP_LIMIT,
  PUBLIC_API_KEY_ROUTE_LIMIT,
  PUBLIC_API_TTL_MS,
  apiKeyTracker,
  authUserTracker,
  clientIpTracker,
  ipOnlyKey,
} from './public-api-rate-limit';

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: 'public-api',
          ttl: PUBLIC_API_TTL_MS,
          limit: PUBLIC_API_IP_LIMIT,
          getTracker: (req) => clientIpTracker(req),
          generateKey: ipOnlyKey,
        },
        {
          name: 'public-api-route',
          ttl: PUBLIC_API_TTL_MS,
          limit: PUBLIC_API_KEY_ROUTE_LIMIT,
          getTracker: (req) => `${clientIpTracker(req)}|${apiKeyTracker(req)}`,
        },
        {
          name: 'auth',
          ttl: PUBLIC_API_TTL_MS,
          limit: 5,
          getTracker: (req) => authUserTracker(req),
        },
      ],
      errorMessage: (_context, detail) => {
        if (detail.limit <= 5) {
          return 'Muitas tentativas. Aguarde um minuto e tente novamente.';
        }
        if (detail.limit >= PUBLIC_API_IP_LIMIT) {
          return 'Limite de requisicoes do IP excedido. Tente novamente em instantes.';
        }
        return 'Limite de requisicoes desta rota excedido. Tente novamente em instantes.';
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
    NetworkMaintenancesModule,
    PreRegistrationsModule,
    ConsultaModule,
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
    PublicMaintenancesController,
    PublicPreCadastroController,
    PublicConsultaController,
  ],
  exports: [ApiKeysModule],
})
export class PublicApiModule {}
