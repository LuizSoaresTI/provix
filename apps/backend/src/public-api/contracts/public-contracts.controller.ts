import {
  Controller,
  Get,
  Post,
  Param,
  UseGuards,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ContractsService } from '../../isp/contracts/contracts.service';
import { ClientsService } from '../../isp/clients/clients.service';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { ApiKeyContext } from '../common/api-key-context.decorator';
import { ApiKeyContext as ApiKeyContextType } from '../api-keys/api-keys.service';
import {
  CONTRACT_ACTION,
  CONTRACT_DETAIL,
  CONTRACT_ITEM,
  jsonExample,
} from '../common/public-api.examples';
import {
  sanitizeContractPublic,
  sanitizeContractsPublic,
} from '../common/public-api.mapper';

@ApiTags('Contratos')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({
  description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota',
})
@Controller('v1')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicContractsController {
  constructor(
    private readonly contractsService: ContractsService,
    private readonly clientsService: ClientsService,
  ) {}

  private buildLogContext(apiKey: ApiKeyContextType) {
    const keyLabel = apiKey.keyName || `#${apiKey.keyId}`;
    return {
      userId: 'api',
      userName: `API Key: ${keyLabel}`,
    };
  }

  @Get('clients/:clientId/contracts')
  @ApiOperation({
    summary: 'Listar contratos do cliente',
    description:
      'Allow-list sem notes. Inclui is_online (boolean | null).',
  })
  @ApiParam({ name: 'clientId', description: 'ID do cliente' })
  @ApiResponse({
    status: 200,
    description:
      'Array: id, type, status, start_date, end_date, price, due_day, pppoe_username, ip_address, service_plan_id, pop_id, mikrotik_synced, created_at, is_online.',
    content: jsonExample([CONTRACT_ITEM]),
  })
  @ApiResponse({ status: 404, description: 'Cliente nao encontrado' })
  async findByClient(
    @ApiProviderSlug() providerSlug: string,
    @Param('clientId') clientId: string,
  ) {
    try {
      await this.clientsService.findOne(providerSlug, clientId);
      const contracts = await this.contractsService.findByClientPublic(providerSlug, clientId);
      return sanitizeContractsPublic(contracts);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException('Erro ao listar contratos do cliente');
    }
  }

  @Get('contracts/:id')
  @ApiOperation({
    summary: 'Buscar contrato por ID',
    description: 'Mesma allow-list da listagem + notes. Inclui is_online.',
  })
  @ApiParam({ name: 'id', description: 'ID do contrato' })
  @ApiResponse({
    status: 200,
    description:
      'Detalhe com notes e is_online. Nao expoe pppoe_password, portal_password_hash, mikrotik_sync_error, nas_type.',
    content: jsonExample(CONTRACT_DETAIL),
  })
  @ApiResponse({ status: 404, description: 'Contrato nao encontrado' })
  async findOne(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
  ) {
    try {
      const contract = await this.contractsService.findOnePublic(providerSlug, id);
      return sanitizeContractPublic(contract, true);
    } catch (error) {
      throw error;
    }
  }

  @Post('contracts/:id/suspend')
  @ApiOperation({
    summary: 'Suspender contrato',
    description: 'Sem body. Somente contrato ativo.',
  })
  @ApiParam({ name: 'id', description: 'ID do contrato' })
  @ApiResponse({
    status: 201,
    description: '{ message, status, mikrotikWarning? }. status = suspended.',
    content: jsonExample(CONTRACT_ACTION),
  })
  @ApiResponse({ status: 404, description: 'Contrato nao encontrado' })
  async suspend(
    @ApiProviderSlug() providerSlug: string,
    @ApiKeyContext() apiKey: ApiKeyContextType,
    @Param('id') id: string,
  ) {
    try {
      const result = await this.contractsService.suspendContract(
        providerSlug,
        id,
        this.buildLogContext(apiKey),
      );
      return {
        message: result.message,
        status: result.status,
        ...(result.mikrotikWarning ? { mikrotikWarning: result.mikrotikWarning } : {}),
      };
    } catch (error) {
      throw error;
    }
  }

  @Post('contracts/:id/reactivate')
  @ApiOperation({
    summary: 'Reativar contrato',
    description: 'Sem body. Somente contrato suspenso.',
  })
  @ApiParam({ name: 'id', description: 'ID do contrato' })
  @ApiResponse({
    status: 201,
    description: '{ message, status, mikrotikWarning? }. status = active.',
    content: jsonExample({ ...CONTRACT_ACTION, message: 'Contrato reativado com sucesso', status: 'active' }),
  })
  @ApiResponse({ status: 400, description: 'Contrato nao esta suspenso' })
  @ApiResponse({ status: 404, description: 'Contrato nao encontrado' })
  async reactivate(
    @ApiProviderSlug() providerSlug: string,
    @ApiKeyContext() apiKey: ApiKeyContextType,
    @Param('id') id: string,
  ) {
    try {
      const result = await this.contractsService.reactivateContract(
        providerSlug,
        id,
        this.buildLogContext(apiKey),
      );
      return {
        message: result.message,
        status: result.status,
        ...(result.mikrotikWarning ? { mikrotikWarning: result.mikrotikWarning } : {}),
      };
    } catch (error) {
      throw error;
    }
  }
}
