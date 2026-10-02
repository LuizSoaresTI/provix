import { Controller, Post, Get, Body, Param, HttpCode, Logger, ParseIntPipe } from '@nestjs/common';
import { SicoobService } from './sicoob.service';

@Controller('webhooks/sicoob')
export class SicoobWebhookController {
  private readonly logger = new Logger(SicoobWebhookController.name);

  constructor(private sicoobService: SicoobService) {}

  @Get('pix/:slug')
  @HttpCode(200)
  validateWebhook() {
    return { ok: true };
  }

  @Post('pix/:slug')
  @HttpCode(200)
  async receivePixWebhook(@Param('slug') slug: string, @Body() payload: any) {
    this.logger.log(`Webhook PIX Sicoob recebido: slug=${slug}`);
    await this.sicoobService.processPixWebhook(slug, payload);
    return { ok: true };
  }

  @Get('pix/:slug/:accountId(\\d+)')
  @HttpCode(200)
  validateWebhookByAccount() {
    return { ok: true };
  }

  @Post('pix/:slug/:accountId(\\d+)')
  @HttpCode(200)
  async receivePixWebhookByAccount(
    @Param('slug') slug: string,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Body() payload: any,
  ) {
    this.logger.log(`Webhook PIX Sicoob recebido: slug=${slug}, accountId=${accountId}`);
    await this.sicoobService.processPixWebhook(slug, payload, accountId);
    return { ok: true };
  }

  /** Alias — Sicoob as vezes cadastra URL com sufixo /pix extra. */
  @Get('pix/:slug/pix')
  @HttpCode(200)
  validateWebhookAlias() {
    return { ok: true };
  }

  @Post('pix/:slug/pix')
  @HttpCode(200)
  async receivePixWebhookAlias(@Param('slug') slug: string, @Body() payload: any) {
    this.logger.warn(`Webhook PIX Sicoob (URL alias /pix): slug=${slug}`);
    await this.sicoobService.processPixWebhook(slug, payload);
    return { ok: true };
  }

  @Get('boleto/:slug')
  @HttpCode(200)
  validateBoletoWebhook() {
    return { ok: true };
  }

  @Post('boleto/:slug')
  @HttpCode(200)
  async receiveBoletoWebhook(@Param('slug') slug: string, @Body() payload: any) {
    this.logger.log(`Webhook Boleto Sicoob recebido: slug=${slug}`);
    try {
      await this.sicoobService.processBoletoPagamento(slug, payload);
    } catch {
      // erro interno nao pode retornar 500 para o Sicoob
    }
    return { ok: true };
  }

  @Get('boleto/:slug/:accountId(\\d+)')
  @HttpCode(200)
  validateBoletoWebhookByAccount() {
    return { ok: true };
  }

  @Post('boleto/:slug/:accountId(\\d+)')
  @HttpCode(200)
  async receiveBoletoWebhookByAccount(
    @Param('slug') slug: string,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Body() payload: any,
  ) {
    this.logger.log(`Webhook Boleto Sicoob recebido: slug=${slug}, accountId=${accountId}`);
    try {
      await this.sicoobService.processBoletoPagamento(slug, payload, accountId);
    } catch {
      // erro interno nao pode retornar 500 para o Sicoob
    }
    return { ok: true };
  }
}
