import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';
import { InvoiceColumnCache } from './invoice-column-cache';
import { BoletoStorageWriter } from './boleto-storage-writer';
import { BoletoPdfResolver } from './boleto-pdf-resolver';
import { BoletoStorageResendService } from './boleto-storage-resend';

/** Storage do Garage. A emissao segue se o upload falhar. */
@Global()
@Module({
  providers: [
    StorageService,
    InvoiceColumnCache,
    BoletoStorageWriter,
    BoletoPdfResolver,
    BoletoStorageResendService,
  ],
  exports: [StorageService, BoletoStorageWriter, BoletoPdfResolver],
})
export class StorageModule {}
