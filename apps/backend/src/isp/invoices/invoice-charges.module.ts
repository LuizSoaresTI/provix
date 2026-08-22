import { Module } from '@nestjs/common';
import { InvoiceChargesService } from './invoice-charges.service';

@Module({
  providers: [InvoiceChargesService],
  exports: [InvoiceChargesService],
})
export class InvoiceChargesModule {}
