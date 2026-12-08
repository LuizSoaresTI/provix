import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  NotFoundException,
  InternalServerErrorException,
  ServiceUnavailableException,
  HttpCode,
  HttpStatus,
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
import { OccurrencesService } from '../../isp/occurrences/occurrences.service';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import {
  jsonExample,
  OCCURRENCE,
  OCCURRENCE_CLOSED,
  OCCURRENCE_CREATED,
  OCCURRENCE_TYPES,
} from '../common/public-api.examples';
import { isTableNotFoundError } from '../common/mysql-errors.util';
import {
  sanitizeOccurrencePublic,
  sanitizeOccurrencesPublic,
} from '../common/public-api.mapper';
import { PublicCreateOccurrenceDto } from './dto/public-create-occurrence.dto';
import { PublicClosedOccurrenceDto } from './dto/public-closed-occurrence.dto';
import { CreateOccurrenceDto } from '../../isp/occurrences/dto/create-occurrence.dto';

@ApiTags('Ocorrencias')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({
  description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota',
})
@Controller('v1/occurrences')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicOccurrencesController {
  constructor(private readonly occurrencesService: OccurrencesService) {}

  private readonly occurrencesUnavailableMessage =
    'Modulo de ocorrencias indisponivel neste ambiente — tabela occurrences nao encontrada. Em producao (superget) opera normalmente.';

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

  private handleOccurrencesError(error: unknown): never {
    if (isTableNotFoundError(error)) {
      throw new ServiceUnavailableException(this.occurrencesUnavailableMessage);
    }
    if (error instanceof BadRequestException || error instanceof NotFoundException) {
      throw error;
    }
    throw new InternalServerErrorException('Erro ao processar ocorrencias');
  }

  @Get()
  @ApiOperation({ summary: 'Listar ocorrencias' })
  @ApiQuery({ name: 'contract_id', required: false })
  @ApiQuery({ name: 'client_id', required: false })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['open', 'in_progress', 'closed'],
  })
  @ApiQuery({ name: 'page', required: false, description: 'Default 1' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Default 20, max 100',
  })
  @ApiResponse({
    status: 200,
    description:
      'Array: id, number, contract_id, type, title, description, status, opened_by, opened_at, closed_at, resolution, scheduled_at.',
    content: jsonExample([OCCURRENCE]),
  })
  async findAll(
    @ApiProviderSlug() providerSlug: string,
    @Query('contract_id') contractId?: string,
    @Query('client_id') clientId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      if (status && !['open', 'in_progress', 'closed'].includes(status)) {
        throw new BadRequestException('Parametro status invalido');
      }

      const pagination = this.parsePagination(page, limit);
      const occurrences = await this.occurrencesService.findAllPublic(providerSlug, {
        contractId,
        clientId,
        status,
        page: pagination.page,
        limit: pagination.limit,
      });
      return sanitizeOccurrencesPublic(occurrences);
    } catch (error) {
      this.handleOccurrencesError(error);
    }
  }

  @Get('types')
  @ApiOperation({ summary: 'Tipos de ocorrencia' })
  @ApiResponse({ status: 200, description: 'Tipos aceitos ao abrir ocorrencia.', content: jsonExample(OCCURRENCE_TYPES) })
  types() {
    return [
      { id: 'remote', name: 'Remoto' },
      { id: 'presential', name: 'Presencial' },
    ];
  }

  @Post('encerrada')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Registrar ocorrencia ja encerrada' })
  @ApiResponse({ status: 201, description: 'Ocorrencia criada e ja encerrada.', content: jsonExample(OCCURRENCE_CLOSED) })
  async registerClosed(
    @ApiProviderSlug() providerSlug: string,
    @Body() body: PublicClosedOccurrenceDto,
  ) {
    try {
      return await this.occurrencesService.registerClosedPublic(
        providerSlug,
        body.contract_id,
        body.description,
      );
    } catch (error) {
      this.handleOccurrencesError(error);
    }
  }

  @Get(':id')
  @ApiOperation({ summary: 'Buscar ocorrencia por ID' })
  @ApiParam({ name: 'id', description: 'ID da ocorrencia' })
  @ApiResponse({
    status: 200,
    description: 'Mesma allow-list da listagem. O detalhe nao traz scheduled_at.',
    content: jsonExample({
      id: OCCURRENCE.id,
      number: OCCURRENCE.number,
      contract_id: OCCURRENCE.contract_id,
      type: OCCURRENCE.type,
      title: OCCURRENCE.title,
      description: OCCURRENCE.description,
      status: OCCURRENCE.status,
      opened_by: OCCURRENCE.opened_by,
      opened_at: OCCURRENCE.opened_at,
      closed_at: OCCURRENCE.closed_at,
      resolution: OCCURRENCE.resolution,
    }),
  })
  @ApiResponse({ status: 404, description: 'Ocorrencia nao encontrada' })
  async findOne(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
  ) {
    try {
      const occurrence = await this.occurrencesService.findOnePublic(
        providerSlug,
        id,
      );
      return sanitizeOccurrencePublic(occurrence);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.handleOccurrencesError(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Abrir ocorrencia' })
  @ApiResponse({
    status: 201,
    description: '{ id, number, message }',
    content: jsonExample(OCCURRENCE_CREATED),
  })
  @ApiResponse({ status: 404, description: 'Contrato nao encontrado' })
  async create(
    @ApiProviderSlug() providerSlug: string,
    @Body() body: PublicCreateOccurrenceDto,
  ) {
    try {
      const dto: CreateOccurrenceDto = {
        title: body.title,
        description: body.description,
        type: body.type || 'remote',
        category: body.occurrence_category,
        sector: body.sector,
        responsibleUserId: body.responsible_user_id,
      };

      const result = await this.occurrencesService.create(
        providerSlug,
        body.contract_id,
        dto,
        'api',
      );

      return {
        id: result.id,
        number: result.number,
        message: 'Ocorrencia cadastrada com sucesso',
      };
    } catch (error) {
      this.handleOccurrencesError(error);
    }
  }
}
