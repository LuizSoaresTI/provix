import { Module } from '@nestjs/common';
import { BillingSchedulerService } from './billing-scheduler.service';
import { PppoeSessionsSchedulerService } from './pppoe-sessions-scheduler.service';
import { ContractsModule } from '../contracts/contracts.module';
import { ClientsModule } from '../clients/clients.module';
import { PaymentPromisesModule } from '../payment-promises/payment-promises.module';
import { NfcomModule } from '../nfcom/nfcom.module';
import { PppoeModule } from '../pppoe/pppoe.module';
import { InvoiceChargesModule } from '../invoices/invoice-charges.module';

@Module({
  imports: [ContractsModule, ClientsModule, PaymentPromisesModule, NfcomModule, PppoeModule, InvoiceChargesModule],
  providers: [BillingSchedulerService, PppoeSessionsSchedulerService],
  exports: [BillingSchedulerService, PppoeSessionsSchedulerService],
})
export class SchedulerModule {}
