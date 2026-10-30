import { Body, Controller, Get, HttpCode, Logger, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { SicrediSettlementService } from './sicredi-settlement.service';

@Controller('webhooks/sicredi')
export class SicrediWebhookController {
  private readonly logger = new Logger(SicrediWebhookController.name);

  constructor(private readonly settlement: SicrediSettlementService) {}

  @Get('boleto/:slug/:accountId/:token')
  @HttpCode(200)
  async validar(
    @Param('slug') slug: string,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('token') token: string,
    @Req() req: Request,
  ) {
    await this.settlement.validarAcesso(slug, accountId, token, this.ip(req));
    return { ok: true };
  }

  @Post('boleto/:slug/:accountId/:token')
  @HttpCode(200)
  async receber(
    @Param('slug') slug: string,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('token') token: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const resultado = await this.settlement.registrarEvento(
      slug,
      accountId,
      token,
      body,
      req.headers as Record<string, unknown>,
      this.ip(req),
    );
    if (resultado.processar && resultado.logId) {
      this.settlement.processarLog(slug, resultado.logId).catch((err) => {
        this.logger.error(`Sicredi webhook processamento slug=${slug} log=${resultado.logId} ${err?.name || 'erro'}`);
      });
    }
    return { ok: true };
  }

  private ip(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    const bruto = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    return String(bruto || req.ip || '').split(',')[0].trim().slice(0, 64);
  }
}
