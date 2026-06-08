import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { ReportsService } from './reports.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/reports')
export class ReportsController {
  constructor(private reportsService: ReportsService) {}

  @Get('financeiro/boletos-recebidos')
  boletosRecebidos(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Request() req: any,
  ) {
    return this.reportsService.boletosRecebidos(slug, start, end, req.user?.id);
  }

  @Get('financeiro/boletos-cancelados')
  boletosCancelados(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Request() req: any,
  ) {
    return this.reportsService.boletosCancelados(slug, start, end, req.user?.id);
  }

  @Get('financeiro/boletos-baixados')
  boletosBaixados(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Request() req: any,
  ) {
    return this.reportsService.boletosBaixados(slug, start, end, req.user?.id);
  }

  @Get('contratos/ativacoes')
  ativacoes(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Request() req: any,
  ) {
    return this.reportsService.contratoAtivacoes(slug, start, end, req.user?.id);
  }

  @Get('contratos/cancelamentos')
  cancelamentos(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Request() req: any,
  ) {
    return this.reportsService.contratoCancelamentos(slug, start, end, req.user?.id);
  }

  @Get('atendimento/ocorrencias')
  ocorrencias(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Request() req: any,
  ) {
    return this.reportsService.ocorrencias(slug, start, end, req.user?.id);
  }

  @Get('atendimento/os')
  ordensServico(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Request() req: any,
  ) {
    return this.reportsService.ordensServico(slug, start, end, req.user?.id);
  }

  @Get('tecnico/logs-autenticacao')
  logsAuth(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Query('nas_id') nasId?: string,
    @Request() req?: any,
  ) {
    return this.reportsService.logsAutenticacao(
      slug,
      start,
      end,
      nasId ? parseInt(nasId, 10) : undefined,
      req?.user?.id,
    );
  }

  @Get('tecnico/clientes-conectados')
  clientesConectados(@ProviderSlug() slug: string, @Query('nas_id') nasId?: string) {
    return this.reportsService.clientesConectadosPorNas(slug, nasId ? parseInt(nasId, 10) : undefined);
  }

  @Get('tecnico/ip-fixo')
  ipFixo(@ProviderSlug() slug: string) {
    return this.reportsService.clientesIpFixo(slug);
  }

  @Get('ftth/onu')
  onu(@ProviderSlug() slug: string, @Query('olt_id') oltId?: string) {
    return this.reportsService.onuReport(slug, oltId ? parseInt(oltId, 10) : undefined);
  }

  @Get('ftth/onu-sinal')
  onuSinal(@ProviderSlug() slug: string, @Query('olt_id') oltId?: string) {
    return this.reportsService.onuSinalReport(slug, oltId ? parseInt(oltId, 10) : undefined);
  }

  @Get('saved')
  getSaved(@ProviderSlug() slug: string, @Query('type') type?: string) {
    return this.reportsService.getSavedReports(slug, type);
  }
}
