import { Controller, Post, Body, Param, HttpCode, Get } from '@nestjs/common';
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

  @Post('boleto/:slug')
  @HttpCode(200)
  async boletoWebhook(@Param('slug') slug: string, @Body() body: any) {
    const token = body?.notification || body?.token;
    if (token) await this.efiService.processChargeNotification(slug, token);
    return { ok: true };
  }
}
