import { Module } from '@nestjs/common';
import { InvoicesService } from './invoices.service';
import { InvoicesController } from './invoices.controller';
import { ServicePlansModule } from '../service-plans/service-plans.module';
import { ClientsModule } from '../clients/clients.module';

@Module({
  imports: [ServicePlansModule, ClientsModule],
  providers: [InvoicesService],
  controllers: [InvoicesController],
  exports: [InvoicesService],
})
export class InvoicesModule {}
