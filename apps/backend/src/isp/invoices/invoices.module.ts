import { Module } from '@nestjs/common';
import { InvoicesService } from './invoices.service';
import { EfiImportService } from './efi-import.service';
import { InvoiceChargesModule } from './invoice-charges.module';
import { InvoicesController } from './invoices.controller';
import { ServicePlansModule } from '../service-plans/service-plans.module';
import { ClientsModule } from '../clients/clients.module';
import { PaymentPromisesModule } from '../payment-promises/payment-promises.module';

@Module({
  imports: [ServicePlansModule, ClientsModule, PaymentPromisesModule, InvoiceChargesModule],
  providers: [InvoicesService, EfiImportService],
  controllers: [InvoicesController],
  exports: [InvoicesService, EfiImportService, InvoiceChargesModule],
})
export class InvoicesModule {}
