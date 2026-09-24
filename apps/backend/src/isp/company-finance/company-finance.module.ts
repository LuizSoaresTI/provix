import { Module } from '@nestjs/common';
import { CompanyFinanceController } from './company-finance.controller';
import { CategoriesService } from './categories.service';
import { AccountsPayableService } from './accounts-payable.service';
import { AccountsReceivableService } from './accounts-receivable.service';
import { TransactionsService } from './transactions.service';
import { CashflowService } from './cashflow.service';
import { FinancingService } from './financing.service';
import { UserCashboxService } from './user-cashbox.service';

@Module({
  controllers: [CompanyFinanceController],
  providers: [
    CategoriesService,
    AccountsPayableService,
    AccountsReceivableService,
    TransactionsService,
    CashflowService,
    FinancingService,
    UserCashboxService,
  ],
  exports: [UserCashboxService],
})
export class CompanyFinanceModule {}
