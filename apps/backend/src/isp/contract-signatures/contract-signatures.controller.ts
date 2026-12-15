import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { getClientIp } from '../../common/client-ip';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { ContractSignaturesService } from './contract-signatures.service';
import { RejectContractSignatureDto } from './dto/reject-contract-signature.dto';
import { SendContractSignatureDto } from './dto/send-contract-signature.dto';

function requestHost(req: { headers?: Record<string, string | string[] | undefined> }): string {
  const forwarded = req.headers?.['x-forwarded-host'];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (value) return value;
  const host = req.headers?.host;
  return Array.isArray(host) ? host[0] : host || '';
}

@UseGuards(JwtAuthGuard)
@Controller('isp/contracts/:contractId/signature')
export class ContractSignaturesController {
  constructor(private readonly service: ContractSignaturesService) {}

  @Get()
  get(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Request() req: any,
  ) {
    return this.service.getForAttendant(slug, contractId, requestHost(req));
  }

  @Post('send')
  send(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body() dto: SendContractSignatureDto,
    @Request() req: any,
  ) {
    return this.service.send(
      slug,
      contractId,
      dto.channel,
      req.user?.id,
      req.user?.name,
      getClientIp(req) || undefined,
      requestHost(req),
    );
  }

  @Post('confirm')
  confirm(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Request() req: any,
  ) {
    return this.service.confirm(
      slug,
      contractId,
      req.user?.id,
      req.user?.name,
      getClientIp(req) || undefined,
      requestHost(req),
    );
  }

  @Post('reject')
  reject(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body() dto: RejectContractSignatureDto,
    @Request() req: any,
  ) {
    return this.service.reject(
      slug,
      contractId,
      dto.reason,
      req.user?.id,
      req.user?.name,
      getClientIp(req) || undefined,
      requestHost(req),
    );
  }

  @Get('document')
  async document(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Query('kind') kind: string | undefined,
    @Res() res: Response,
  ) {
    const documentKind = kind === 'comodato' ? 'comodato' : 'contrato';
    const pdf = await this.service.signedPdfForContract(slug, contractId, documentKind);
    const filename = documentKind === 'comodato'
      ? `termo-comodato-${contractId}-assinado.pdf`
      : `contrato-${contractId}-assinado.pdf`;
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Content-Length': pdf.length,
      'Cache-Control': 'private, no-store',
    });
    res.end(pdf);
  }

  @Get('photo')
  async photo(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Res() res: Response,
  ) {
    const file = await this.service.readPhotoForContract(slug, contractId);
    res.set({
      'Content-Type': file.mime,
      'Content-Length': file.buffer.length,
      'Cache-Control': 'private, no-store',
    });
    res.end(file.buffer);
  }
}

@UseGuards(JwtAuthGuard)
@Controller('isp/clients/:clientId/contract-signatures')
export class ClientContractSignaturesController {
  constructor(private readonly service: ContractSignaturesService) {}

  @Get()
  list(
    @ProviderSlug() slug: string,
    @Param('clientId', ParseIntPipe) clientId: number,
  ) {
    return this.service.listForClient(slug, clientId);
  }
}

@UseGuards(JwtAuthGuard)
@Controller('isp/signature-notifications')
export class SignatureNotificationsController {
  constructor(private readonly service: ContractSignaturesService) {}

  @Get()
  list(@ProviderSlug() slug: string, @Request() req: { user?: { id?: number | string } }) {
    return this.service.listNotifications(slug, Number(req.user?.id));
  }

  @Post(':id/read')
  read(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Request() req: { user?: { id?: number | string } },
  ) {
    return this.service.markNotificationRead(slug, Number(req.user?.id), id);
  }
}
