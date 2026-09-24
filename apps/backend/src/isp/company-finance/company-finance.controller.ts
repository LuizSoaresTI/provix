import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CategoriesService } from './categories.service';
import { AccountsPayableService } from './accounts-payable.service';
import { AccountsReceivableService } from './accounts-receivable.service';
import { TransactionsService } from './transactions.service';
import { CashflowService } from './cashflow.service';
import { FinancingService } from './financing.service';
import { UserCashboxService } from './user-cashbox.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CreateAccountsPayableDto } from './dto/create-accounts-payable.dto';
import { UpdateAccountsPayableDto } from './dto/update-accounts-payable.dto';
import { PayAccountDto } from './dto/pay-account.dto';
import { CreateAccountsReceivableDto } from './dto/create-accounts-receivable.dto';
import { UpdateAccountsReceivableDto } from './dto/update-accounts-receivable.dto';
import { ReceiveAccountDto } from './dto/receive-account.dto';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { CashflowFilterDto } from './dto/cashflow-filter.dto';
import { CreateFinancingDto } from './dto/create-financing.dto';
import { PayInstallmentDto } from './dto/pay-installment.dto';

@Controller('isp/company-finance')
@UseGuards(JwtAuthGuard)
export class CompanyFinanceController {
  constructor(
    private categoriesService: CategoriesService,
    private accountsPayableService: AccountsPayableService,
    private accountsReceivableService: AccountsReceivableService,
    private transactionsService: TransactionsService,
    private cashflowService: CashflowService,
    private financingService: FinancingService,
    private userCashboxService: UserCashboxService,
  ) {}

  @Get('categories')
  findCategories(@ProviderSlug() slug: string, @Query('type') type?: string) {
    return this.categoriesService.findAll(slug, type);
  }

  @Get('categories/:id/subtypes')
  findCategorySubtypes(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.categoriesService.findSubtypes(slug, id);
  }

  @Post('categories')
  createCategory(@ProviderSlug() slug: string, @Body() dto: CreateCategoryDto) {
    return this.categoriesService.create(slug, dto);
  }

  @Patch('categories/:id')
  updateCategory(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categoriesService.update(slug, id, dto);
  }

  @Patch('categories/:id/toggle')
  toggleCategory(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.categoriesService.toggleActive(slug, id);
  }

  @Get('accounts-payable/stats')
  payableStats(@ProviderSlug() slug: string) {
    return this.accountsPayableService.getStats(slug);
  }

  @Get('accounts-payable')
  findPayables(
    @ProviderSlug() slug: string,
    @Query('status') status?: string,
    @Query('category_id') categoryId?: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
  ) {
    return this.accountsPayableService.findAll(slug, { status, categoryId, dateFrom, dateTo });
  }

  @Post('accounts-payable')
  createPayable(
    @ProviderSlug() slug: string,
    @Body() dto: CreateAccountsPayableDto,
    @Request() req: { user?: { id?: number } },
  ) {
    return this.accountsPayableService.create(slug, dto, req.user?.id);
  }

  @Get('accounts-payable/:id')
  findPayable(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.accountsPayableService.findOne(slug, id);
  }

  @Patch('accounts-payable/:id')
  updatePayable(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAccountsPayableDto,
  ) {
    return this.accountsPayableService.update(slug, id, dto);
  }

  @Post('accounts-payable/:id/pay')
  payPayable(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PayAccountDto,
  ) {
    return this.accountsPayableService.pay(slug, id, dto);
  }

  @Post('accounts-payable/:id/cancel')
  cancelPayable(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.accountsPayableService.cancel(slug, id);
  }

  @Get('accounts-receivable/stats')
  receivableStats(@ProviderSlug() slug: string) {
    return this.accountsReceivableService.getStats(slug);
  }

  @Get('accounts-receivable')
  findReceivables(
    @ProviderSlug() slug: string,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
  ) {
    return this.accountsReceivableService.findAll(slug, { status, type, dateFrom, dateTo });
  }

  @Post('accounts-receivable')
  createReceivable(
    @ProviderSlug() slug: string,
    @Body() dto: CreateAccountsReceivableDto,
    @Request() req: { user?: { id?: number } },
  ) {
    return this.accountsReceivableService.create(slug, dto, req.user?.id);
  }

  @Get('accounts-receivable/:id')
  findReceivable(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.accountsReceivableService.findOne(slug, id);
  }

  @Patch('accounts-receivable/:id')
  updateReceivable(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAccountsReceivableDto,
  ) {
    return this.accountsReceivableService.update(slug, id, dto);
  }

  @Post('accounts-receivable/:id/receive')
  receiveReceivable(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReceiveAccountDto,
  ) {
    return this.accountsReceivableService.receive(slug, id, dto);
  }

  @Post('accounts-receivable/:id/cancel')
  cancelReceivable(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.accountsReceivableService.cancel(slug, id);
  }

  @Get('transactions')
  findTransactions(
    @ProviderSlug() slug: string,
    @Query('type') type?: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
  ) {
    return this.transactionsService.findAll(slug, { type, dateFrom, dateTo });
  }

  @Post('transactions')
  createTransaction(
    @ProviderSlug() slug: string,
    @Body() dto: CreateTransactionDto,
    @Request() req: { user?: { id?: number } },
  ) {
    return this.transactionsService.create(slug, dto, req.user?.id);
  }

  @Delete('transactions/:id')
  deleteTransaction(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.transactionsService.delete(slug, id);
  }

  @Get('cashflow')
  cashflow(@ProviderSlug() slug: string, @Query() filters: CashflowFilterDto) {
    return this.cashflowService.getSummary(slug, filters);
  }

  @Get('cashboxes')
  listCashboxes(
    @ProviderSlug() slug: string,
    @Query('date_from') dateFrom: string | undefined,
    @Query('date_to') dateTo: string | undefined,
    @Request() req: { user?: { id?: string | number; role?: string } },
  ) {
    return this.userCashboxService.list(slug, req.user || {}, { dateFrom, dateTo });
  }

  @Get('cashboxes/:id')
  getCashbox(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Query('date_from') dateFrom: string | undefined,
    @Query('date_to') dateTo: string | undefined,
    @Request() req: { user?: { id?: string | number; role?: string } },
  ) {
    return this.userCashboxService.getEntries(slug, id, req.user || {}, { dateFrom, dateTo });
  }

  @Get('open-invoices-by-nas')
  getOpenInvoicesByNas(@ProviderSlug() slug: string) {
    return this.cashflowService.getOpenInvoicesByNas(slug);
  }

  @Get('open-invoices-detail-by-nas')
  getOpenInvoicesDetailByNas(
    @ProviderSlug() slug: string,
    @Query('nas_id') nasId?: string,
    @Query('status') status?: string,
    @Query('due_date_from') dueDateFrom?: string,
    @Query('due_date_to') dueDateTo?: string,
  ) {
    return this.cashflowService.getOpenInvoicesDetailByNas(slug, {
      nasId: nasId ? +nasId : undefined,
      status,
      dueDateFrom,
      dueDateTo,
    });
  }

  @Get('financing/stats')
  financingStats(@ProviderSlug() slug: string) {
    return this.financingService.getStats(slug);
  }

  @Get('financing')
  findFinancings(@ProviderSlug() slug: string) {
    return this.financingService.findAll(slug);
  }

  @Post('financing')
  createFinancing(
    @ProviderSlug() slug: string,
    @Body() dto: CreateFinancingDto,
    @Request() req: { user?: { id?: number } },
  ) {
    return this.financingService.create(slug, dto, req.user?.id);
  }

  @Get('financing/:id')
  findFinancing(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.financingService.findOne(slug, id);
  }

  @Post('financing/:id/cancel')
  cancelFinancing(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.financingService.cancel(slug, id);
  }

  @Post('financing/:id/installments/:installmentId/pay')
  payInstallment(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Param('installmentId', ParseIntPipe) installmentId: number,
    @Body() dto: PayInstallmentDto,
  ) {
    return this.financingService.payInstallment(slug, id, installmentId, dto);
  }
}
