import { Controller, Post, Get, Body, Param, HttpCode } from '@nestjs/common';
import { AsaasService } from './asaas.service';

@Controller('webhooks/asaas')
export class AsaasWebhookController {
  constructor(private asaasService: AsaasService) {}

  // Validacao de URL (navegador ou painel Asaas)
  @Get(':slug')
  @HttpCode(200)
  webhookValidate() {
    return { ok: true };
  }

  @Post(':slug')
  @HttpCode(200)
  async webhook(@Param('slug') slug: string, @Body() body: any) {
    this.asaasService.processWebhook(slug, body).catch((err) =>
      console.error(`[AsaasWebhook] Erro ao processar para ${slug}:`, err),
    );
    return { received: true };
  }
}
