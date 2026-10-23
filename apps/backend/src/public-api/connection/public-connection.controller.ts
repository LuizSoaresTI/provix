import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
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
import { IsOptional, IsString } from 'class-validator';
import { ContractsService } from '../../isp/contracts/contracts.service';
import { PppoeService } from '../../isp/pppoe/pppoe.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { ACTION_OK, CONNECTION, DIAGNOSIS, jsonExample, TRUST_RELEASE } from '../common/public-api.examples';

class TrustReleaseBody {
  @IsOptional()
  @IsString()
  motivo?: string;
}

@ApiTags('Conexao')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({ description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota' })
@Controller('v1')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicConnectionController {
  constructor(
    private readonly contractsService: ContractsService,
    private readonly pppoeService: PppoeService,
  ) {}

  @Get('contracts/:contractId/conexao')
  @ApiOperation({
    summary: 'Servico e conexao do contrato',
    description:
      'Online vem do RADIUS ou do Mikrotik, conforme a NAS. O sinal da ONU e o ultimo medido, para responder em segundos. A consulta ao vivo fica em onu-status.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 200, description: 'Servico, sessao, ONU e endereco do contrato.', content: jsonExample(CONNECTION) })
  connection(
    @ApiProviderSlug() providerSlug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    return this.pppoeService.getConnectionSnapshot(providerSlug, contractId);
  }

  @Get('contracts/:contractId/diagnostico')
  @ApiOperation({ summary: 'Diagnostico curto do acesso' })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 200, description: 'Texto curto do diagnostico.', content: jsonExample(DIAGNOSIS) })
  async diagnosis(
    @ApiProviderSlug() providerSlug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    const snapshot = await this.pppoeService.getConnectionSnapshot(providerSlug, contractId);
    return { msg: snapshot.diagnostico };
  }

  @Post('contracts/:contractId/liberacao-confianca')
  @ApiOperation({
    summary: 'Reativar contrato suspenso',
    description: 'Libera o contrato suspenso. RADIUS volta a banda do plano. Mikrotik restaura o perfil PPPoE.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 201, description: 'Contrato reativado.', content: jsonExample(TRUST_RELEASE) })
  async trustRelease(
    @ApiProviderSlug() providerSlug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body() body: TrustReleaseBody,
  ) {
    const motivo = body?.motivo?.trim();
    const result = await this.contractsService.reactivateContract(providerSlug, contractId, {
      userName: 'API publica',
      action: motivo
        ? `Liberacao por comprovante — ${motivo}`
        : 'Liberacao por comprovante',
    });
    return {
      success: true,
      message: result.message,
      status: result.status,
    };
  }

  @Post('contracts/:contractId/reiniciar-sessao')
  @ApiOperation({
    summary: 'Derrubar a sessao PPPoE',
    description:
      'NAS radius_nas envia Disconnect RADIUS. NAS mikrotik_api remove a sessao ativa na API do roteador. Nao altera login nem senha.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 201, description: 'Sessao PPPoE derrubada.', content: jsonExample({ ...ACTION_OK, message: 'Sessao PPPoE encerrada.' }) })
  async restartSession(
    @ApiProviderSlug() providerSlug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    await this.contractsService.findOnePublic(providerSlug, contractId);
    return this.pppoeService.restartSession(providerSlug, contractId, {
      userName: 'API publica',
    });
  }
}
