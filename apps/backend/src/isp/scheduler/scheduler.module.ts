import { Module } from '@nestjs/common';
import { BillingSchedulerService } from './billing-scheduler.service';
import { PppoeSessionsSchedulerService } from './pppoe-sessions-scheduler.service';
import { LytexReconciliationService } from './lytex-reconciliation.service';
import { EfiReconciliationService } from './efi-reconciliation.service';
import { SicoobReconciliationService } from './sicoob-reconciliation.service';
import { SicrediReconciliationService } from './sicredi-reconciliation.service';
import { ContractsModule } from '../contracts/contracts.module';
import { ClientsModule } from '../clients/clients.module';
import { PaymentPromisesModule } from '../payment-promises/payment-promises.module';
import { NfcomModule } from '../nfcom/nfcom.module';
import { PppoeModule } from '../pppoe/pppoe.module';
import { InvoiceChargesModule } from '../invoices/invoice-charges.module';
import { GatewaysModule } from '../gateways/gateways.module';

@Module({
  imports: [
    ContractsModule,
    ClientsModule,
    PaymentPromisesModule,
    NfcomModule,
    PppoeModule,
    InvoiceChargesModule,
    GatewaysModule,
  ],
  providers: [
    BillingSchedulerService,
    PppoeSessionsSchedulerService,
    LytexReconciliationService,
    EfiReconciliationService,
    SicoobReconciliationService,
    SicrediReconciliationService,
  ],
  exports: [
    BillingSchedulerService,
    PppoeSessionsSchedulerService,
    LytexReconciliationService,
    EfiReconciliationService,
    SicoobReconciliationService,
    SicrediReconciliationService,
  ],
})
export class SchedulerModule {}