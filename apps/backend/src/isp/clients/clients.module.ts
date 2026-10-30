import { Module, forwardRef } from '@nestjs/common';
import { ClientsService } from './clients.service';
import { ClientsController } from './clients.controller';
import { DocumentsService } from './documents/documents.service';
import { DocumentsController } from './documents/documents.controller';
import { NotesService } from './notes/notes.service';
import { NotesController } from './notes/notes.controller';
import { ActivityLogsService } from './activity-logs/activity-logs.service';
import { ActivityLogsController } from './activity-logs/activity-logs.controller';
import { ClientBillingService } from './client-billing.service';
import { ClientBillingController } from './client-billing.controller';
import { SearchController } from './search.controller';
import { GatewaysModule } from '../gateways/gateways.module';
import { IspCompanyModule } from '../company/isp-company.module';
import { InvoiceChargesModule } from '../invoices/invoice-charges.module';
import { FinancialModule } from '../financial/financial.module';
import { CompanyFinanceModule } from '../company-finance/company-finance.module';
import { NfcomModule } from '../nfcom/nfcom.module';

@Module({
  imports: [
    forwardRef(() => GatewaysModule),
    IspCompanyModule,
    InvoiceChargesModule,
    forwardRef(() => FinancialModule),
    CompanyFinanceModule,
    NfcomModule,
  ],
  providers: [
    ClientsService,
    DocumentsService,
    NotesService,
    ActivityLogsService,
    ClientBillingService,
  ],
  controllers: [
    ClientsController,
    DocumentsController,
    NotesController,
    ActivityLogsController,
    ClientBillingController,
    SearchController,
  ],
  exports: [ClientsService, ActivityLogsService, ClientBillingService, DocumentsService],
})
export class ClientsModule {}
