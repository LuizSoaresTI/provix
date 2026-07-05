import { Controller, Post, Get, Body, Param, HttpCode, ParseIntPipe } from '@nestjs/common';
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

  @Get(':slug/:accountId')
  @HttpCode(200)
  webhookValidateByAccount() {
    return { ok: true };
  }

  @Post(':slug/:accountId')
  @HttpCode(200)
  async webhookByAccount(
    @Param('slug') slug: string,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Body() body: any,
  ) {
    this.asaasService.processWebhook(slug, body, accountId).catch((err) =>
      console.error(`[AsaasWebhook] Erro ao processar para ${slug}/${accountId}:`, err),
    );
    return { received: true };
  }
}
