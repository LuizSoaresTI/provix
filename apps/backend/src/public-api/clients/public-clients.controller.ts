import {
  BadRequestException,
  Controller,
  Get,
  Patch,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  InternalServerErrorException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ClientsService } from '../../isp/clients/clients.service';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { ApiKeyContext } from '../common/api-key-context.decorator';
import { ApiKeyContext as ApiKeyContextType } from '../api-keys/api-keys.service';
import { CLIENT_DETAIL, CLIENT_LIST, jsonExample } from '../common/public-api.examples';
import { sanitizeClientDetail } from '../common/public-api.mapper';
import { PublicCreateClientDto } from './dto/public-create-client.dto';
import { PublicUpdateClientDto } from './dto/public-update-client.dto';
import { toCreateClientDto, toUpdateClientDto } from './public-clients.mapper';

@ApiTags('Clientes')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({
  description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota',
})
@Controller('v1/clients')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicClientsController {
  constructor(private readonly clientsService: ClientsService) {}

  private parsePagination(page?: string, limit?: string) {
    const parsedPage = page ? parseInt(page, 10) : 1;
    const parsedLimit = limit ? parseInt(limit, 10) : 20;

    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new BadRequestException('Parametro page invalido');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
      throw new BadRequestException('Parametro limit invalido');
    }
    if (parsedLimit > 100) {
      throw new BadRequestException('Parametro limit nao pode ser maior que 100');
    }

    return { page: parsedPage, limit: parsedLimit };
  }

  @Get()
  @ApiOperation({
    summary: 'Listar clientes',
    description:
      'Lista paginada. Envelope { data, total, page, limit, totalPages }. Sem status, omite cancelled.',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Nome, email, CPF/CNPJ ou login PPPoE',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['active', 'inactive', 'suspended', 'cancelled'],
  })
  @ApiQuery({ name: 'person_type', required: false, enum: ['pf', 'pj'] })
  @ApiQuery({ name: 'page', required: false, description: 'Default 1' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Default 20, max 100',
  })
  @ApiResponse({
    status: 200,
    description:
      'Lista paginada. Cada item: id, name, cpf_cnpj, person_type?, email, phone, whatsapp, status, address_city, address_state, address_zip, created_at.',
    content: jsonExample(CLIENT_LIST),
  })
  async findAll(
    @ApiProviderSlug() providerSlug: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('person_type') personType?: string,
  ) {
    try {
      const pagination = this.parsePagination(page, limit);

      if (personType && personType !== 'pf' && personType !== 'pj') {
        throw new BadRequestException('Parametro person_type invalido — use pf ou pj');
      }

      if (
        status &&
        !['active', 'inactive', 'suspended', 'cancelled'].includes(status)
      ) {
        throw new BadRequestException('Parametro status invalido');
      }

      return await this.clientsService.findAllPublic(providerSlug, {
        search,
        status,
        personType,
        page: pagination.page,
        limit: pagination.limit,
      });
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new InternalServerErrorException('Erro ao listar clientes');
    }
  }

  @Get(':id')
  @ApiOperation({ summary: 'Buscar cliente por ID' })
  @ApiParam({ name: 'id', description: 'ID do cliente' })
  @ApiResponse({
    status: 200,
    description:
      'Detalhe: id, name, cpf_cnpj, person_type?, email, phone, whatsapp, birth_date, status, endereco completo, address_zone?, notes, created_at. Omitidos: asaas_customer_id, created_by, ie_indicador, inscricao_estadual, nfcom_automatica.',
    content: jsonExample(CLIENT_DETAIL),
  })
  @ApiResponse({ status: 404, description: 'Cliente nao encontrado' })
  async findOne(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
  ) {
    try {
      const client = await this.clientsService.findOnePublic(providerSlug, id);
      return sanitizeClientDetail(client);
    } catch (error) {
      throw error;
    }
  }

  @Post()
  @ApiOperation({ summary: 'Criar cliente' })
  @ApiResponse({
    status: 201,
    description: 'Cliente criado. Mesma allow-list do GET por ID.',
    content: jsonExample(CLIENT_DETAIL),
  })
  async create(
    @ApiProviderSlug() providerSlug: string,
    @ApiKeyContext() apiKey: ApiKeyContextType,
    @Body() dto: PublicCreateClientDto,
  ) {
    try {
      const createdBy = `api:${apiKey.keyId}`;
      const created = await this.clientsService.create(
        providerSlug,
        toCreateClientDto(dto),
        createdBy,
      );
      const client = await this.clientsService.findOnePublic(providerSlug, created.id);
      return sanitizeClientDetail(client);
    } catch (error) {
      throw error;
    }
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualizar cliente' })
  @ApiParam({ name: 'id', description: 'ID do cliente' })
  @ApiResponse({
    status: 200,
    description: 'Cliente atualizado. Mesma allow-list do GET por ID.',
    content: jsonExample(CLIENT_DETAIL),
  })
  @ApiResponse({ status: 404, description: 'Cliente nao encontrado' })
  async update(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
    @Body() dto: PublicUpdateClientDto,
  ) {
    try {
      await this.clientsService.update(
        providerSlug,
        id as unknown as number,
        toUpdateClientDto(dto),
      );
      const client = await this.clientsService.findOnePublic(providerSlug, id);
      return sanitizeClientDetail(client);
    } catch (error) {
      throw error;
    }
  }
}
