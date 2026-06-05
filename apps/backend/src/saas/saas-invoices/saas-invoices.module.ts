import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SaasInvoice } from './saas-invoice.entity';
import { SaasInvoicesService } from './saas-invoices.service';
import { SaasInvoicesController } from './saas-invoices.controller';

@Module({
  imports: [TypeOrmModule.forFeature([SaasInvoice])],
  providers: [SaasInvoicesService],
  controllers: [SaasInvoicesController],
  exports: [SaasInvoicesService],
})
export class SaasInvoicesModule {}
