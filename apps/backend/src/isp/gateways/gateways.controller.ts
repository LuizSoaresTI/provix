import { Controller, Get, Post, Put, Delete, Body, UseGuards, UseInterceptors, UploadedFile, Param, Query, ParseIntPipe, HttpCode, HttpStatus, Req } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { GatewaysService } from './gateways.service';
import { GatewayAccountsService } from './gateway-accounts.service';
import { SaveEfiConfigDto } from './dto/save-efi-config.dto';
import { SaveAsaasConfigDto } from './dto/save-asaas-config.dto';
import { SaveSicoobConfigDto } from './dto/save-sicoob-config.dto';
import { GenerateChargeDto } from './dto/generate-charge.dto';
import { SaveInternalConfigDto } from './dto/save-internal-config.dto';
import { GenerateInternalPixDto } from './dto/generate-internal-pix.dto';
import { CreateGatewayAccountDto } from './dto/create-gateway-account.dto';
import { UpdateGatewayAccountDto } from './dto/update-gateway-account.dto';
import { Request } from 'express';
import { InternalBillingService } from './internal/internal-billing.service';
import { LytexService } from './lytex/lytex.service';
import { SicrediSettlementService } from './sicredi/sicredi-settlement.service';
import { SicrediWebhookRegisterDto } from './dto/sicredi-webhook-register.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/gateways')
export class GatewaysController {
  constructor(
    private gatewaysService: GatewaysService,
    private gatewayAccountsService: GatewayAccountsService,
    private internalBillingService: InternalBillingService,
    private lytexService: LytexService,
    private sicrediSettlement: SicrediSettlementService,
  ) {}

  @Get('efi/config')
  getEfiConfig(@ProviderSlug() slug: string) {
    return this.gatewaysService.getEfiConfig(slug);
  }

  @Post('efi/config')
  @UseInterceptors(FileInterceptor('cert', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  saveEfiConfig(
    @ProviderSlug() slug: string,
    @Body() dto: SaveEfiConfigDto,
    @UploadedFile() cert?: Express.Multer.File,
  ) {
    return this.gatewaysService.saveEfiConfig(slug, dto, cert);
  }

  @Get('asaas/config')
  getAsaasConfig(@ProviderSlug() slug: string) {
    return this.gatewaysService.getAsaasConfig(slug);
  }

  @Post('asaas/config')
  saveAsaasConfig(@ProviderSlug() slug: string, @Body() dto: SaveAsaasConfigDto) {
    return this.gatewaysService.saveAsaasConfig(slug, dto);
  }

  @Get('sicoob/config')
  getSicoobConfig(@ProviderSlug() slug: string) {
    return this.gatewaysService.getSicoobConfig(slug);
  }

  @Post('sicoob/config')
  @UseInterceptors(FileInterceptor('cert', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  saveSicoobConfig(
    @ProviderSlug() slug: string,
    @Body() dto: SaveSicoobConfigDto,
    @UploadedFile() cert?: Express.Multer.File,
  ) {
    return this.gatewaysService.saveSicoobConfig(slug, dto, cert);
  }

  @Post('sicoob/register-webhook')
  registerSicoobWebhook(@ProviderSlug() slug: string) {
    return this.gatewaysService.registerSicoobWebhook(slug);
  }

  @Post('sicoob/register-webhook-boleto')
  registerSicoobWebhookBoleto(@ProviderSlug() slug: string) {
    return this.gatewaysService.registerSicoobWebhookBoleto(slug);
  }

  @Get('internal/config')
  getInternalConfig(@ProviderSlug() slug: string) {
    return this.internalBillingService.getConfig(slug);
  }

  @Get('configured')
  async getConfigured(@ProviderSlug() slug: string) {
    const [gateways, accounts_by_type] = await Promise.all([
      this.gatewaysService.getConfigured(slug),
      this.gatewaysService.getAccountsByType(slug),
    ]);
    return { gateways, accounts_by_type };
  }

  @Post('internal/config')
  saveInternalConfig(@ProviderSlug() slug: string, @Body() dto: SaveInternalConfigDto) {
    return this.internalBillingService.saveConfig(slug, dto);
  }

  @Post('internal/pix')
  generateInternalPix(@ProviderSlug() slug: string, @Body() dto: GenerateInternalPixDto) {
    return this.internalBillingService.generatePix(slug, dto.invoice_id);
  }

  @Post('charge')
  generateCharge(@ProviderSlug() slug: string, @Body() dto: GenerateChargeDto) {
    return this.gatewaysService.generateCharge(slug, dto.invoice_id, dto.payment_method, dto.gateway);
  }

  // TEMPORARIO - remover na Parte 4
  // Padrao do modulo: slug vem do JWT (@ProviderSlug), nao do path.
  @Post('lytex/test-invoice')
  async testLytexInvoice(@ProviderSlug() slug: string) {
    return this.lytexService.generateInvoice(slug, {
      client: {
        treatmentPronoun: 'you',
        name: 'Valerio de Aguiar Zorzato',
        type: 'pf',
        cpfCnpj: '96050176876',
        email: 'valerio@gmail.com',
        cellphone: '78798798798',
        address: {
          zip: '35170128',
          city: 'Coronel Fabriciano',
          street: 'Rua Doutor Moacir Byrro',
          state: 'MG',
          zone: 'Centro',
        },
      },
      items: [{ name: 'Teste sandbox Lytex Provix', quantity: 1, value: 5 }],
      dueDate: '2026-09-15',
      paymentMethods: {
        pix: { enable: true },
        boleto: { enable: true },
        creditCard: { enable: false },
      },
      referenceId: `provix-lytex-test-${Date.now()}`,
    });
  }

  @Get('accounts')
  listAccounts(@ProviderSlug() slug: string, @Query('type') type?: string) {
    return this.gatewayAccountsService.listAccounts(slug, type);
  }

  @Get('accounts/:id')
  getAccount(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.gatewayAccountsService.getAccount(slug, id);
  }

  @Post('accounts')
  @UseInterceptors(FileInterceptor('cert', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  createAccount(
    @ProviderSlug() slug: string,
    @Body() dto: CreateGatewayAccountDto,
    @UploadedFile() cert?: Express.Multer.File,
  ) {
    return this.gatewayAccountsService.createAccount(slug, dto, cert);
  }

  @Put('accounts/:id')
  @UseInterceptors(FileInterceptor('cert', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  updateAccount(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGatewayAccountDto,
    @UploadedFile() cert?: Express.Multer.File,
  ) {
    return this.gatewayAccountsService.updateAccount(slug, id, dto, cert);
  }

  @Post('accounts/:id/set-default')
  setDefaultAccount(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.gatewayAccountsService.setDefault(slug, id);
  }

  @Post('accounts/:id/toggle-active')
  toggleActiveAccount(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.gatewayAccountsService.toggleActive(slug, id);
  }

  @Post('accounts/:id/sicredi/test-connection')
  @HttpCode(HttpStatus.OK)
  testSicrediConnection(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.gatewayAccountsService.testarConexaoSicredi(slug, id);
  }

  @Post('accounts/:id/sicredi/webhook/register')
  @HttpCode(HttpStatus.OK)
  registerSicrediWebhook(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SicrediWebhookRegisterDto,
    @Req() req: Request,
  ) {
    const user = (req as Request & { user?: { id?: string; name?: string; email?: string } }).user;
    return this.sicrediSettlement.registrarContrato(slug, id, dto.substituir, {
      id: user?.id,
      name: user?.name,
      email: user?.email,
    });
  }

  @Get('accounts/:id/sicredi/webhook/status')
  sicrediWebhookStatus(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.sicrediSettlement.statusContrato(slug, id);
  }

  @Get('accounts/:id/sicredi/monitor')
  sicrediMonitor(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.sicrediSettlement.monitorar(slug, id);
  }

  @Delete('accounts/:id')
  deleteAccount(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.gatewayAccountsService.deleteAccount(slug, id);
  }
}
