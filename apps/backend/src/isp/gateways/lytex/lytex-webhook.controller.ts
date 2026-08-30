import { Controller, Post, Body, Param, HttpCode, Logger, Req } from '@nestjs/common';
import { Request } from 'express';
import { LytexService } from './lytex.service';

@Controller('webhooks/lytex')
export class LytexWebhookController {
  private readonly logger = new Logger(LytexWebhookController.name);

  constructor(private lytexService: LytexService) {}

  @Post(':slug')
  @HttpCode(200)
  async receiveWebhook(@Param('slug') slug: string, @Body() payload: any, @Req() req: Request) {
    let logId: number | null = null;
    try {
      logId = await this.lytexService.logRawWebhook(slug, payload, req.headers as Record<string, unknown>);
    } catch (err: any) {
      this.logger.error(
        `Falha ao gravar webhook Lytex cru slug=${slug}: ${err?.message || err}`,
      );
    }
    try {
      const done = await this.lytexService.processWebhook(slug, payload);
      if (done && logId) {
        await this.lytexService.markWebhookProcessed(slug, logId);
      }
    } catch (err: any) {
      this.logger.error(`Falha ao processar webhook Lytex slug=${slug}: ${err?.message || err}`);
    }
    return { ok: true };
  }
}
