import { Module } from '@nestjs/common';
import { SaasInvoicesModule } from '../saas-invoices/saas-invoices.module';
import { SaasInternalBillingService } from './saas-internal-billing.service';
import { SaasInternalBillingController } from './saas-internal-billing.controller';

@Module({
  imports: [SaasInvoicesModule],
  providers: [SaasInternalBillingService],
  controllers: [SaasInternalBillingController],
})
export class SaasInternalBillingModule {}
