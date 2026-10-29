import { Controller, Get, Post, Patch, Param, Body, Query, Request, UseGuards, ParseIntPipe, UseInterceptors, UploadedFile, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { InvoicesService } from './invoices.service';
import { EfiImportService } from './efi-import.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { getClientIp } from '../../common/client-ip';
import { GenerateInvoiceDto } from './dto/generate-invoice.dto';
import { CreateAgreementDto } from './dto/create-agreement.dto';
import { GenerateBatchDto } from './dto/generate-batch.dto';
import { PayInvoiceDto } from './dto/pay-invoice.dto';
import { CommitEfiImportDto } from './dto/commit-efi-import.dto';
import { SaveBillingSettingsDto } from './dto/save-billing-settings.dto';

@Controller('isp/invoices')
@UseGuards(JwtAuthGuard)
export class InvoicesController {
  constructor(
    private readonly service: InvoicesService,
    private readonly efiImportService: EfiImportService,
  ) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Query('status') status?: string, @Query('clientId') clientId?: string, @Query('referenceMonth') referenceMonth?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.service.findAll(slug, { status, clientId, referenceMonth, page: page ? +page : 1, limit: limit ? +limit : 15 });
  }

  @Get('stats')
  getStats(@ProviderSlug() slug: string) { return this.service.getMonthlyStats(slug); }

  @Get('billing-settings')
  @UseGuards(RolesGuard)
  @Roles('admin', 'financial')
  getBillingSettings(@ProviderSlug() slug: string) {
    return this.service.getBillingSettings(slug);
  }

  @Post('billing-settings')
  @UseGuards(RolesGuard)
  @Roles('admin', 'financial')
  saveBillingSettings(@ProviderSlug() slug: string, @Body() dto: SaveBillingSettingsDto) {
    return this.service.saveBillingSettings(slug, dto);
  }

  @Post('import-efi/preview')
  @UseGuards(RolesGuard)
  @Roles('admin', 'financial')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  previewEfiImport(
    @ProviderSlug() slug: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req: any,
  ) {
    this.efiImportService.assertFinancialRole(req.user?.role);
    if (!file?.buffer?.length) throw new BadRequestException('Arquivo XLS obrigatorio');
    return this.efiImportService.preview(slug, file.buffer);
  }

  @Post('import-efi/commit')
  @UseGuards(RolesGuard)
  @Roles('admin', 'financial')
  commitEfiImport(
    @ProviderSlug() slug: string,
    @Body() dto: CommitEfiImportDto,
    @Request() req: any,
  ) {
    this.efiImportService.assertFinancialRole(req.user?.role);
    return this.efiImportService.commit(slug, dto.lines, {
      userId: req.user?.id,
      userName: req.user?.name,
    });
  }

  @Get(':id/boleto-pdf')
  findBoletoPdf(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.findBoletoPdf(slug, id);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) { return this.service.findOne(slug, id); }

  @Post('agreement')
  @UseGuards(RolesGuard)
  @Roles('admin', 'financial')
  createAgreement(@ProviderSlug() slug: string, @Body() dto: CreateAgreementDto, @Request() req: any) {
    return this.service.createAgreement(slug, dto, {
      userId: req.user?.id,
      userName: req.user?.name,
      userRole: req.user?.role,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Post('generate')
  @UseGuards(RolesGuard)
  @Roles('admin', 'financial')
  generate(@ProviderSlug() slug: string, @Body() dto: GenerateInvoiceDto, @Request() req: any) {
    return this.service.generateInvoice(slug, dto, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Post('generate-batch')
  @UseGuards(RolesGuard)
  @Roles('admin', 'financial')
  generateBatch(@ProviderSlug() slug: string, @Body() dto: GenerateBatchDto, @Request() req: any) {
    return this.service.generateBatch(slug, dto, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Patch(':id/pay')
  pay(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number, @Body() dto: PayInvoiceDto, @Request() req: any) {
    return this.service.payInvoice(slug, id, dto, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Patch(':id/cancel')
  cancel(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body('reason') reason: string,
    @Request() req: any,
  ) {
    return this.service.cancelInvoice(slug, id, reason, {
      userId: req.user?.id,
      userName: req.user?.name,
      userRole: req.user?.role,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Patch('update-overdue')
  updateOverdue(@ProviderSlug() slug: string) { return this.service.updateOverdueInvoices(slug); }
}
