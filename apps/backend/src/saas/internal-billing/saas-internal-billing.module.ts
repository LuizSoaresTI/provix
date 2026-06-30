import { Module } from '@nestjs/common';
import { SaasInvoicesModule } from '../saas-invoices/saas-invoices.module';
import { SharedPdfModule } from '../../shared/pdf/shared-pdf.module';
import { SaasInternalBillingService } from './saas-internal-billing.service';
import { SaasBillingPdfService } from './saas-billing-pdf.service';
import { SaasInternalBillingController } from './saas-internal-billing.controller';

@Module({
  imports: [SaasInvoicesModule, SharedPdfModule],
  providers: [SaasInternalBillingService, SaasBillingPdfService],
  controllers: [SaasInternalBillingController],
})
export class SaasInternalBillingModule {}
