import {
  Controller,
  Get,
  Post,
  InternalServerErrorException,
  Param,
  ParseIntPipe,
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
import { ContractsService } from '../../isp/contracts/contracts.service';
import { OnuService } from '../../isp/olt/onu.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { ACTION_OK, jsonExample, ONU_STATUS } from '../common/public-api.examples';
import { sanitizeOnuStatusPublic } from '../common/public-api.mapper';

@ApiTags('FTTx')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({ description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota' })
@Controller('v1')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicFttxController {
  constructor(
    private readonly contractsService: ContractsService,
    private readonly onuService: OnuService,
  ) {}

  @Get('contracts/:contractId/onu-status')
  @ApiOperation({
    summary: 'Sinal e status da ONU',
    description:
      'Consulta ao vivo na OLT, a mesma da aba FTTx do contrato. online true = ONU no ar, false = sem sinal, null = a consulta nao concluiu. signal e o RX da ONU em dBm. onu_tx_dbm e o TX quando a OLT informa. Pode levar ate dois minutos.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 200, description: 'Sinal e estado da ONU na OLT.', content: jsonExample(ONU_STATUS) })
  async onuStatus(
    @ApiProviderSlug() providerSlug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    await this.contractsService.findOnePublic(providerSlug, contractId);
    try {
      const status = await this.onuService.checkStatus(providerSlug, contractId);
      return sanitizeOnuStatusPublic(contractId, status as Record<string, unknown>);
    } catch {
      throw new InternalServerErrorException('Erro ao consultar o sinal da ONU');
    }
  }

  @Post('contracts/:contractId/reiniciar-onu')
  @ApiOperation({
    summary: 'Reiniciar ONU',
    description: 'Reinicia a ONU na OLT Huawei do contrato. Nao altera o PPPoE.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 201, description: 'Reinicio enviado para a ONU.', content: jsonExample({ ...ACTION_OK, message: 'ONU reiniciada.' }) })
  async resetOnu(
    @ApiProviderSlug() providerSlug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    await this.contractsService.findOnePublic(providerSlug, contractId);
    const result = await this.onuService.reset(providerSlug, contractId);
    return {
      success: result.success === true,
      message: result.message,
    };
  }
}
