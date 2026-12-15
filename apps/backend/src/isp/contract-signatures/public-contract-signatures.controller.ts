import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFiles,
  UseInterceptors,
  Body,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Request, Response } from 'express';
import { getClientIp } from '../../common/client-ip';
import { ContractSignaturesService } from './contract-signatures.service';

@Controller('assinatura')
export class PublicContractSignaturesController {
  constructor(private readonly service: ContractSignaturesService) {}

  @Get(':slug/:token')
  summary(@Param('slug') slug: string, @Param('token') token: string) {
    return this.service.publicSummary(slug, token);
  }

  @Get(':slug/:token/documentos/:kind')
  async document(
    @Param('slug') slug: string,
    @Param('token') token: string,
    @Param('kind') kind: string,
    @Res() res: Response,
  ) {
    const pdf = await this.service.publicPdf(slug, token, kind);
    const filename = kind === 'comodato' ? 'termo-comodato.pdf' : 'contrato.pdf';
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Content-Length': pdf.length,
      'Cache-Control': 'private, no-store',
    });
    res.end(pdf);
  }

  @Get(':slug/:token/assinado')
  async signed(
    @Param('slug') slug: string,
    @Param('token') token: string,
    @Query('kind') kind: string | undefined,
    @Res() res: Response,
  ) {
    const documentKind = kind === 'comodato' ? 'comodato' : 'contrato';
    const pdf = await this.service.publicSignedPdf(slug, token, documentKind);
    const filename = documentKind === 'comodato' ? 'termo-comodato-assinado.pdf' : 'contrato-assinado.pdf';
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Content-Length': pdf.length,
      'Cache-Control': 'private, no-store',
    });
    res.end(pdf);
  }

  @Get(':slug/:token/foto')
  async photo(
    @Param('slug') slug: string,
    @Param('token') token: string,
    @Res() res: Response,
  ) {
    const file = await this.service.publicPhoto(slug, token);
    res.set({
      'Content-Type': file.mime,
      'Content-Length': file.buffer.length,
      'Cache-Control': 'private, no-store',
    });
    res.end(file.buffer);
  }

  @Post(':slug/:token/foto')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'rosto', maxCount: 1 },
        { name: 'documento', maxCount: 1 },
        { name: 'assinatura', maxCount: 1 },
      ],
      {
        storage: memoryStorage(),
        limits: { fileSize: 8 * 1024 * 1024 },
      },
    ),
  )
  upload(
    @Param('slug') slug: string,
    @Param('token') token: string,
    @UploadedFiles() files: { rosto?: Express.Multer.File[]; documento?: Express.Multer.File[]; assinatura?: Express.Multer.File[] },
    @Body() body: { latitude?: string; longitude?: string; accuracy?: string },
    @Req() req: Request,
  ) {
    const agent = req.headers['user-agent'];
    return this.service.publicUpload(
      slug,
      token,
      files?.rosto?.[0],
      files?.documento?.[0],
      files?.assinatura?.[0],
      getClientIp(req) || undefined,
      Array.isArray(agent) ? agent[0] : agent,
      body?.latitude,
      body?.longitude,
      body?.accuracy,
    );
  }
}
