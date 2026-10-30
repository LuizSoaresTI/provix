import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseIntPipe,
  BadRequestException,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { NfcomService } from './nfcom.service';
import {
  AprovarLoteDto,
  AprovarNfcomDto,
  EmitirLoteDto,
  CancelarNfcomDto,
  ExcluirRejeitadasSemFaturaDto,
  UpdateNfcomSettingsDto,
} from './dto/nfcom.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/nfcom')
export class NfcomController {
  constructor(private readonly nfcomService: NfcomService) {}

  private parsePopId(popId?: string): number | undefined {
    if (popId == null || popId === '') return undefined;
    const parsed = Number(popId);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new BadRequestException('POP invalido');
    }
    return parsed;
  }

  @Get('settings')
  getSettings(@ProviderSlug() slug: string) {
    return this.nfcomService.getSettings(slug);
  }

  @Patch('settings')
  updateSettings(@ProviderSlug() slug: string, @Body() dto: UpdateNfcomSettingsDto) {
    return this.nfcomService.updateSettings(slug, dto);
  }

  @Post('certificado')
  @UseInterceptors(FileInterceptor('certificado', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadCertificado(
    @ProviderSlug() slug: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Arquivo certificado (.pfx) obrigatorio');
    }
    return this.nfcomService.uploadCertificado(slug, file.buffer, file.originalname);
  }

  @Get('status-servico')
  statusServico(
    @ProviderSlug() slug: string,
    @Query('ambiente') ambiente: string = 'homologacao',
  ) {
    return this.nfcomService.statusServico(slug, ambiente);
  }

  @Get()
  findAll(
    @ProviderSlug() slug: string,
    @Query('competencia') competencia?: string,
    @Query('status') status?: string,
    @Query('tipo') tipo?: string,
    @Query('pop_id') popId?: string,
    @Query('sem_fatura') semFatura?: string,
  ) {
    return this.nfcomService.findAll(slug, {
      competencia,
      status,
      tipo,
      popId: this.parsePopId(popId),
      semFatura: semFatura === '1' || semFatura === 'true',
    });
  }

  @Get('resumo')
  resumoPorPop(
    @ProviderSlug() slug: string,
    @Query('competencia') competencia?: string,
  ) {
    if (!competencia || !/^\d{4}-\d{2}$/.test(competencia)) {
      throw new BadRequestException('Competencia invalida');
    }
    return this.nfcomService.resumoPorPop(slug, competencia);
  }

  @Get('invoice/:invoiceId')
  findByInvoice(
    @ProviderSlug() slug: string,
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ) {
    return this.nfcomService.findByInvoice(slug, invoiceId);
  }

  @Get('pendentes-aprovacao')
  findPendentesAprovacao(@ProviderSlug() slug: string) {
    return this.nfcomService.findPendentesAprovacao(slug);
  }

  @Get('lote/:competencia/xml')
  async downloadXmlsLote(
    @ProviderSlug() slug: string,
    @Param('competencia') competencia: string,
    @Res() res: Response,
  ) {
    return this.nfcomService.downloadXmlsLote(slug, competencia, res);
  }

  @Get(':id/xml')
  async downloadXml(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.nfcomService.downloadXml(slug, id);
    res.set({
      'Content-Type': 'application/xml; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Get(':id/danfe')
  async downloadDanfe(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.nfcomService.downloadDanfe(slug, id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Get(':id')
  findOne(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.nfcomService.findOne(slug, id);
  }

  @Post('preparar/:invoiceId')
  preparar(
    @ProviderSlug() slug: string,
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ) {
    return this.nfcomService.preparar(slug, invoiceId);
  }

  @Post('emitir/:invoiceId')
  emitir(
    @ProviderSlug() slug: string,
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ) {
    return this.nfcomService.emitir(slug, invoiceId);
  }

  @Post('preparar-lote')
  prepararLote(@ProviderSlug() slug: string, @Body() dto: EmitirLoteDto) {
    return this.nfcomService.prepararLote(slug, dto.competencia);
  }

  @Post('lote')
  emitirLote(@ProviderSlug() slug: string, @Body() dto: EmitirLoteDto) {
    return this.nfcomService.emitirLote(slug, dto.competencia);
  }

  @Post('aprovar-lote')
  aprovarLote(@ProviderSlug() slug: string, @Body() dto: AprovarLoteDto) {
    return this.nfcomService.aprovarLote(slug, dto.ids, dto.data_emissao);
  }

  @Post('excluir-rejeitadas-sem-fatura')
  excluirRejeitadasSemFatura(
    @ProviderSlug() slug: string,
    @Body() dto: ExcluirRejeitadasSemFaturaDto,
  ) {
    return this.nfcomService.excluirRejeitadasSemFatura(slug, {
      competencia: dto.competencia,
      popId: dto.pop_id,
    });
  }

  @Post(':id/aprovar')
  aprovar(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AprovarNfcomDto,
  ) {
    return this.nfcomService.aprovarETransmitir(slug, id, dto?.data_emissao);
  }

  @Post(':id/cancelar')
  cancelar(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelarNfcomDto,
  ) {
    return this.nfcomService.cancelar(slug, id, dto.motivo);
  }
}
