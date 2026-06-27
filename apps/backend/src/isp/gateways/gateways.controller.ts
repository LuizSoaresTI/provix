import { Controller, Get, Post, Body, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { GatewaysService } from './gateways.service';
import { SaveEfiConfigDto } from './dto/save-efi-config.dto';
import { SaveAsaasConfigDto } from './dto/save-asaas-config.dto';
import { SaveSicoobConfigDto } from './dto/save-sicoob-config.dto';
import { GenerateChargeDto } from './dto/generate-charge.dto';
import { SaveInternalConfigDto } from './dto/save-internal-config.dto';
import { GenerateInternalPixDto } from './dto/generate-internal-pix.dto';
import { InternalBillingService } from './internal/internal-billing.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/gateways')
export class GatewaysController {
  constructor(
    private gatewaysService: GatewaysService,
    private internalBillingService: InternalBillingService,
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
  getConfigured(@ProviderSlug() slug: string) {
    return this.gatewaysService.getConfigured(slug);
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
}
