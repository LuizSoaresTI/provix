import {
  Controller,
  Post,
  Body,
  Param,
  HttpCode,
  Get,
  ParseIntPipe,
  Req,
  Logger,
} from '@nestjs/common';
import { Request } from 'express';
import { EfiService } from './efi.service';

@Controller('webhooks/efi')
export class EfiWebhookController {
  private readonly logger = new Logger(EfiWebhookController.name);

  constructor(private efiService: EfiService) {}

  // Efí faz GET para validar a URL antes de registrar
  @Get('pix/:slug')
  @HttpCode(200)
  pixWebhookValidate() {
    return { ok: true };
  }

  @Post('pix/:slug')
  @HttpCode(200)
  async pixWebhook(@Param('slug') slug: string, @Body() body: any, @Req() req: Request) {
    const logId = await this.efiService.logRawWebhook(slug, body, req.headers as any, null);
    try {
      await this.efiService.processPixWebhook(slug, body);
      if (logId) await this.efiService.markWebhookProcessed(slug, logId);
    } catch (err: any) {
      this.logger.error(`Efi PIX webhook slug=${slug}: ${err?.message || err}`);
      throw err;
    }
    return { ok: true };
  }

  @Get('pix/:slug/:accountId')
  @HttpCode(200)
  pixWebhookValidateByAccount() {
    return { ok: true };
  }

  @Post('pix/:slug/:accountId')
  @HttpCode(200)
  async pixWebhookByAccount(
    @Param('slug') slug: string,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Body() body: any,
    @Req() req: Request,
  ) {
    const logId = await this.efiService.logRawWebhook(slug, body, req.headers as any, accountId);
    try {
      await this.efiService.processPixWebhook(slug, body, accountId);
      if (logId) await this.efiService.markWebhookProcessed(slug, logId);
    } catch (err: any) {
      this.logger.error(
        `Efi PIX webhook slug=${slug} account=${accountId}: ${err?.message || err}`,
      );
      throw err;
    }
    return { ok: true };
  }

  @Post('boleto/:slug')
  @HttpCode(200)
  async boletoWebhook(@Param('slug') slug: string, @Body() body: any, @Req() req: Request) {
    const logId = await this.efiService.logRawWebhook(slug, body, req.headers as any, null);
    const token = body?.notification || body?.token;
    try {
      if (token) await this.efiService.processChargeNotification(slug, token);
      if (logId) await this.efiService.markWebhookProcessed(slug, logId);
    } catch (err: any) {
      this.logger.error(`Efi boleto webhook slug=${slug}: ${err?.message || err}`);
      // Sempre 200 para a Efí nao desativar a URL; conciliacao cobre falhas.
      this.logger.warn(`Efi boleto webhook slug=${slug}: respondendo ok apos erro (fallback reconciliacao)`);
    }
    return { ok: true };
  }

  @Get('boleto/:slug/:accountId')
  @HttpCode(200)
  boletoWebhookValidateByAccount() {
    return { ok: true };
  }

  @Post('boleto/:slug/:accountId')
  @HttpCode(200)
  async boletoWebhookByAccount(
    @Param('slug') slug: string,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Body() body: any,
    @Req() req: Request,
  ) {
    const logId = await this.efiService.logRawWebhook(slug, body, req.headers as any, accountId);
    const token = body?.notification || body?.token;
    try {
      if (token) await this.efiService.processChargeNotification(slug, token, accountId);
      if (logId) await this.efiService.markWebhookProcessed(slug, logId);
    } catch (err: any) {
      this.logger.error(
        `Efi boleto webhook slug=${slug} account=${accountId}: ${err?.message || err}`,
      );
      this.logger.warn(
        `Efi boleto webhook slug=${slug} account=${accountId}: respondendo ok apos erro (fallback reconciliacao)`,
      );
    }
    return { ok: true };
  }
}
