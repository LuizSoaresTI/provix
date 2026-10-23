import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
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
    description: 'Devolve avisos ativos, dentro do periodo e ainda nao resolvidos. Sem POP, NAS e OLT, o aviso vale para toda a rede. Horario local do servidor.',
  })
  @ApiResponse({ status: 200, content: jsonExample([ITEM]) })
  findAll(@ApiProviderSlug() slug: string) {
    return this.service.listPublic(slug);
  }

  @Get('contratos/:contractId')
  @ApiOperation({
    summary: 'Aviso de manutencao do contrato',
    description: 'Mensagem para URA e integracao. So entra o aviso que alcanca o POP, o NAS ou a OLT do contrato.',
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
}
