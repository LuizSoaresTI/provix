import { BadRequestException, Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { ContractsService } from '../../isp/contracts/contracts.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { jsonExample, LOOKUP_CONTRACTS, TITULAR } from '../common/public-api.examples';

const SITUACAO_TEXTO: Record<string, string> = {
  active: 'Ativo',
  suspended: 'Suspenso',
  inactive: 'Inativo',
  cancelled: 'Cancelado',
};

@ApiTags('Clientes')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({ description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota' })
@Controller('v1/lookup')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicLookupController {
  constructor(private readonly contractsService: ContractsService) {}

  @Get('contracts')
  @ApiOperation({ summary: 'Contratos do cliente pelo CPF ou CNPJ' })
  @ApiQuery({ name: 'cpf_cnpj', required: true })
  @ApiResponse({ status: 200, description: 'Contratos encontrados para o documento.', content: jsonExample(LOOKUP_CONTRACTS) })
  @ApiResponse({ status: 400, description: 'cpf_cnpj precisa ter 11 ou 14 digitos' })
  async byDocument(@ApiProviderSlug() providerSlug: string, @Query('cpf_cnpj') cpfCnpj?: string) {
    const digits = String(cpfCnpj || '').replace(/\D/g, '');
    if (digits.length !== 11 && digits.length !== 14) {
      throw new BadRequestException('Parametro cpf_cnpj invalido');
    }
    const rows = await this.contractsService.findPublicByDocument(providerSlug, digits);
    return rows.map((row: Record<string, unknown>) => ({
      contract_id: row.id,
      client_id: row.client_id,
      client_name: row.client_name,
      cpf_cnpj: row.cpf_cnpj,
      situacao: row.status,
      situacao_texto: SITUACAO_TEXTO[String(row.status)] || String(row.status),
      plan_name: row.plan_name,
      due_day: row.due_day,
      price: row.price == null ? null : Number(row.price),
      open_invoices: Number(row.open_invoices || 0),
      open_amount: Number(row.open_amount || 0),
      address: {
        street: row.address_street,
        number: row.address_number,
        complement: row.address_complement,
        neighborhood: row.address_neighborhood,
        city: row.address_city,
        state: row.address_state,
      },
    }));
  }

  @Get('contracts/:contractId')
  @ApiOperation({ summary: 'Titular do contrato' })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 200, description: 'Cliente dono do contrato.', content: jsonExample(TITULAR) })
  @ApiResponse({ status: 404, description: 'Contrato nao encontrado' })
  titular(
    @ApiProviderSlug() providerSlug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    return this.contractsService.findTitularPublic(providerSlug, contractId);
  }
}
