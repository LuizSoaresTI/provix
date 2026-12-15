import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { NetworkMaintenancesService } from '../../isp/network-maintenances/network-maintenances.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { jsonExample } from '../common/public-api.examples';
import { PublicCreateMaintenanceDto } from './dto/public-create-maintenance.dto';

const ITEM = {
  id: 4,
  description: 'INSTABILIDADE NO LINK IX',
  starts_at: '2026-10-23 15:21:52',
  ends_at: '2026-10-24 15:20:00',
  central_message: 'Informamos uma instabilidade temporaria na rede.',
  ura_message: 'Informamos uma instabilidade temporaria na rede.',
  severity: 3,
  status: 1,
  pop_ids: [1],
  nas_ids: [],
  olt_ids: [],
  cities: [],
  neighborhoods: ['CENTRO'],
  streets: [],
};

@ApiTags('Manutencoes')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({ description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota' })
@Controller('v1/manutencoes')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicMaintenancesController {
  constructor(private readonly service: NetworkMaintenancesService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar manutencoes e falhas ativas',
    description: 'Devolve avisos ativos, dentro do periodo e ainda nao resolvidos. Sem POP, NAS, OLT, cidade, bairro e rua, o aviso vale para toda a rede. Cidade, bairro e rua preenchidos precisam bater juntos. Horario local do servidor.',
  })
  @ApiResponse({ status: 200, content: jsonExample([ITEM]) })
  findAll(@ApiProviderSlug() slug: string) {
    return this.service.listPublic(slug);
  }

  @Get('contratos/:contractId')
  @ApiOperation({
    summary: 'Aviso de manutencao do contrato',
    description: 'Mensagem para URA e integracao. Entra o aviso que alcanca o POP, o NAS ou a OLT do contrato e, quando preenchidos, a cidade, o bairro e a rua da instalacao.',
  })
  @ApiResponse({
    status: 200,
    content: jsonExample({ found: true, messages: [ITEM] }),
  })
  forContract(
    @ApiProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    return this.service.forContract(slug, contractId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Criar manutencao ou falha',
    description: 'Sem POP, NAS, OLT, cidade, bairro e rua, o aviso vale para toda a rede. Cidade sozinha vale a cidade inteira. Bairro e rua restringem o trecho. send_sms fica gravado e nao dispara mensagem. A resposta nao traz observacoes internas nem o flag de SMS.',
  })
  @ApiResponse({ status: 201, content: jsonExample(ITEM) })
  @ApiResponse({ status: 400, description: 'Dados invalidos ou POP, NAS ou OLT inexistente' })
  create(@ApiProviderSlug() slug: string, @Body() body: PublicCreateMaintenanceDto) {
    return this.service.createPublic(slug, {
      description: body.description,
      startsAt: body.starts_at,
      endsAt: body.ends_at,
      centralText: body.central_text,
      uraText: body.ura_text,
      sendSms: body.send_sms,
      isActive: body.is_active,
      severity: body.severity,
      status: body.status,
      popIds: body.pop_ids,
      nasIds: body.nas_ids,
      oltIds: body.olt_ids,
      cities: body.cities,
      neighborhoods: body.neighborhoods,
      streets: body.streets,
    });
  }

  @Post(':id/encerrar')
  @ApiOperation({
    summary: 'Encerrar manutencao',
    description: 'Grava situacao 4 e desativa. Repetir a chamada devolve a mesma manutencao encerrada. Responde erro se o registro continuar ativo ou fora de resolvido.',
  })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, content: jsonExample({ ...ITEM, status: 4, is_active: false }) })
  @ApiResponse({ status: 400, description: 'A manutencao nao foi encerrada' })
  @ApiResponse({ status: 404, description: 'Manutencao nao encontrada' })
  close(@ApiProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.closePublic(slug, id);
  }
}
