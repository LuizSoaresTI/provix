import { Module } from '@nestjs/common';
import { BillingSchedulerService } from './billing-scheduler.service';
import { ContractsModule } from '../contracts/contracts.module';
import { ClientsModule } from '../clients/clients.module';

@Module({
  imports: [ContractsModule, ClientsModule],
  providers: [BillingSchedulerService],
  exports: [BillingSchedulerService],
})
export class SchedulerModule {}
