import { Controller, Post, Body, Param, HttpCode, Get, ParseIntPipe } from '@nestjs/common';
import { EfiService } from './efi.service';

@Controller('webhooks/efi')
export class EfiWebhookController {
  constructor(private efiService: EfiService) {}

  // Efí faz GET para validar a URL antes de registrar
  @Get('pix/:slug')
  @HttpCode(200)
  pixWebhookValidate() { return { ok: true }; }

  @Post('pix/:slug')
  @HttpCode(200)
  async pixWebhook(@Param('slug') slug: string, @Body() body: any) {
    await this.efiService.processPixWebhook(slug, body);
    return { ok: true };
  }

  @Get('pix/:slug/:accountId')
  @HttpCode(200)
  pixWebhookValidateByAccount() { return { ok: true }; }

  @Post('pix/:slug/:accountId')
  @HttpCode(200)
  async pixWebhookByAccount(
    @Param('slug') slug: string,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Body() body: any,
  ) {
    await this.efiService.processPixWebhook(slug, body, accountId);
    return { ok: true };
  }

  @Post('boleto/:slug')
  @HttpCode(200)
  async boletoWebhook(@Param('slug') slug: string, @Body() body: any) {
    const token = body?.notification || body?.token;
    if (token) await this.efiService.processChargeNotification(slug, token);
    return { ok: true };
  }

  @Get('boleto/:slug/:accountId')
  @HttpCode(200)
  boletoWebhookValidateByAccount() { return { ok: true }; }

  @Post('boleto/:slug/:accountId')
  @HttpCode(200)
  async boletoWebhookByAccount(
    @Param('slug') slug: string,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Body() body: any,
  ) {
    const token = body?.notification || body?.token;
    if (token) await this.efiService.processChargeNotification(slug, token, accountId);
    return { ok: true };
  }
}
