import {
  Controller,
  Get,
  Post,
  Param,
  UseGuards,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { ContractsService } from '../../isp/contracts/contracts.service';
import { ClientsService } from '../../isp/clients/clients.service';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { ApiKeyContext } from '../common/api-key-context.decorator';
import { ApiKeyContext as ApiKeyContextType } from '../api-keys/api-keys.service';
import {
  sanitizeContractPublic,
  sanitizeContractsPublic,
} from '../common/public-api.mapper';

@Controller('v1')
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
