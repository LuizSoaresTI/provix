import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CpeWifiService } from '../cpe-managers/cpe-wifi.service';
import { ReportsService } from './reports.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/reports')
export class ReportsController {
  constructor(
    private reportsService: ReportsService,
    private cpeWifiService: CpeWifiService,
  ) {}

  @Get('tecnico/tr069')
  tr069(
    @ProviderSlug() slug: string,
    @Query('status') status?: string,
    @Query('pop_id') popId?: string,
    @Query('q') q?: string,
  ) {
    const parsedPop = popId ? parseInt(popId, 10) : undefined;
    return this.cpeWifiService.report(slug, {
      status: status === 'online' || status === 'offline' ? status : undefined,
      popId: parsedPop && parsedPop > 0 ? parsedPop : undefined,
      q: q?.trim() || undefined,
    });
  }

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

  @Get('financeiro/baixas-por-nas')
  baixasPorNas(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Query('nas_id') nasId?: string,
    @Query('payment_method') paymentMethod?: string,
    @Request() req?: any,
  ) {
    return this.reportsService.baixasPorNas(
      slug,
      start,
      end,
      nasId ? parseInt(nasId, 10) : undefined,
      paymentMethod,
      req?.user?.id,
    );
  }

  @Get('financeiro/clientes-sem-fatura')
  clientesSemFatura(
    @ProviderSlug() slug: string,
    @Query('pop_id') popId?: string,
    @Query('situation') situation?: string,
    @Request() req?: any,
  ) {
    return this.reportsService.clientesSemFatura(
      slug,
      popId ? parseInt(popId, 10) : undefined,
      situation,
      req?.user?.id,
    );
  }

  @Get('financeiro/faturamento-por-conta-portadora')
  faturamentoPorContaPortadora(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Query('gateway') gateway?: string,
    @Request() req?: any,
  ) {
    return this.reportsService.faturamentoPorContaPortadora(
      slug,
      start,
      end,
      gateway,
      req?.user?.id,
    );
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
    @Query('ip') ip?: string,
    @Query('ipv6_pd') ipv6Pd?: string,
    @Query('ipv6_prefix') ipv6Prefix?: string,
    @Query('username') username?: string,
    @Query('online') online?: string,
    @Query('user_detail') userDetail?: string,
    @Request() req?: any,
  ) {
    return this.reportsService.logsAutenticacao(slug, {
      startDate: start,
      endDate: end,
      nasId: nasId ? parseInt(nasId, 10) : undefined,
      ip,
      ipv6Pd,
      ipv6Prefix,
      username,
      onlineOnly: online === '1' || online === 'true',
      userDetail: userDetail === '1' || userDetail === 'true',
      userId: req?.user?.id,
    });
  }

  @Get('tecnico/clientes-conectados')
  clientesConectados(
    @ProviderSlug() slug: string,
    @Query('nas_id') nasId?: string,
    @Query('status') status?: string,
  ) {
    const allowed = ['online', 'offline', 'suspended', 'cancelled', 'todos'] as const;
    const connectionStatus = allowed.includes(status as (typeof allowed)[number])
      ? (status as (typeof allowed)[number])
      : 'online';
    return this.reportsService.clientesConectadosPorNas(
      slug,
      nasId ? parseInt(nasId, 10) : undefined,
      connectionStatus,
    );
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

  @Get('promessas-pagamento')
  promessasPagamento(
    @ProviderSlug() slug: string,
    @Query('status') status: string,
    @Query('date_from') dateFrom: string,
    @Query('date_to') dateTo: string,
    @Request() req: any,
  ) {
    return this.reportsService.promessasPagamento(
      slug,
      dateFrom,
      dateTo,
      status || undefined,
      req.user?.id,
    );
  }

  @Get('fiscal/nfcom-autorizadas')
  nfcomAutorizadas(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Query('ambiente') ambiente?: string,
    @Request() req?: any,
  ) {
    return this.reportsService.nfcomAutorizadas(slug, start, end, ambiente, req?.user?.id);
  }

  @Get('fiscal/nfcom-rejeitadas')
  nfcomRejeitadas(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Request() req: any,
  ) {
    return this.reportsService.nfcomRejeitadas(slug, start, end, req.user?.id);
  }

  @Get('fiscal/nfcom-canceladas')
  nfcomCanceladas(
    @ProviderSlug() slug: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Request() req: any,
  ) {
    return this.reportsService.nfcomCanceladas(slug, start, end, req.user?.id);
  }

  @Get('fiscal/nfcom-resumo-competencia')
  nfcomResumoCompetencia(
    @ProviderSlug() slug: string,
    @Query('competencia') competencia?: string,
    @Request() req?: any,
  ) {
    return this.reportsService.nfcomResumoCompetencia(slug, competencia, req?.user?.id);
  }

  @Get('saved')
  getSaved(@ProviderSlug() slug: string, @Query('type') type?: string) {
    return this.reportsService.getSavedReports(slug, type);
  }
}
