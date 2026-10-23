import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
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
import { OccurrencesService } from '../../isp/occurrences/occurrences.service';
import { OccurrenceServiceOrdersService } from '../../isp/occurrences/occurrence-service-orders.service';
import { UpdateOccurrenceServiceOrderDto } from '../../isp/occurrences/dto/update-occurrence-service-order.dto';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { isTableNotFoundError } from '../common/mysql-errors.util';
import { jsonExample, SERVICE_ORDER, SERVICE_ORDER_PAGE } from '../common/public-api.examples';
import { sanitizeServiceOrderPublic } from '../common/public-api.mapper';
import { PublicCreateServiceOrderDto } from './dto/public-create-service-order.dto';
import { PublicUpdateServiceOrderDto } from './dto/public-update-service-order.dto';

const OS_STATUS = ['open', 'in_progress', 'closed'] as const;

@ApiTags('Ordens de servico')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({ description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota' })
@Controller('v1/service-orders')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicServiceOrdersController {
  constructor(
    private readonly occurrencesService: OccurrencesService,
    private readonly serviceOrdersService: OccurrenceServiceOrdersService,
  ) {}

  private parsePagination(page?: string, limit?: string) {
    const parsedPage = page ? parseInt(page, 10) : 1;
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new BadRequestException('Parametro page invalido');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      throw new BadRequestException('Parametro limit invalido');
    }
    return { page: parsedPage, limit: parsedLimit };
  }

  private parseOptionalId(value: string | undefined, name: string) {
    if (value === undefined || value === '') return undefined;
    if (!/^\d+$/.test(value)) throw new BadRequestException(`Parametro ${name} invalido`);
    const parsed = parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      throw new BadRequestException(`Parametro ${name} invalido`);
    }
    return parsed;
  }

  private handleError(error: unknown): never {
    if (isTableNotFoundError(error)) {
      throw new ServiceUnavailableException('Modulo de ordens de servico indisponivel neste ambiente');
    }
    if (error instanceof BadRequestException || error instanceof NotFoundException) throw error;
    throw new InternalServerErrorException('Erro ao processar ordens de servico');
  }

  @Get()
  @ApiOperation({
    summary: 'Listar ordens de servico',
    description: 'OS ligadas a ocorrencias, as mesmas da aba Ocorrencias do cliente.',
  })
  @ApiQuery({ name: 'client_id', required: false })
  @ApiQuery({ name: 'contract_id', required: false })
  @ApiQuery({ name: 'occurrence_id', required: false })
  @ApiQuery({ name: 'status', required: false, enum: OS_STATUS })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({
    status: 200,
    description: 'Envelope data, total, page, limit, total_pages.',
    content: jsonExample(SERVICE_ORDER_PAGE),
  })
  async findAll(
    @ApiProviderSlug() providerSlug: string,
    @Query('client_id') clientId?: string,
    @Query('contract_id') contractId?: string,
    @Query('occurrence_id') occurrenceId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      if (status && !OS_STATUS.includes(status as (typeof OS_STATUS)[number])) {
        throw new BadRequestException('Parametro status invalido');
      }
      const pagination = this.parsePagination(page, limit);
      const report = await this.serviceOrdersService.findAllPublic(providerSlug, {
        clientId: this.parseOptionalId(clientId, 'client_id'),
        contractId: this.parseOptionalId(contractId, 'contract_id'),
        occurrenceId: this.parseOptionalId(occurrenceId, 'occurrence_id'),
        status,
        page: pagination.page,
        limit: pagination.limit,
      });
      return {
        data: report.data.map((row: Record<string, unknown>) => sanitizeServiceOrderPublic(row)),
        total: report.total,
        page: report.page,
        limit: report.limit,
        total_pages: report.total_pages,
      };
    } catch (error) {
      this.handleError(error);
    }
  }

  @Get(':id')
  @ApiOperation({ summary: 'Buscar ordem de servico por ID' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'Ordem de servico.', content: jsonExample(SERVICE_ORDER) })
  @ApiResponse({ status: 404, description: 'Ordem de servico nao encontrada' })
  async findOne(@ApiProviderSlug() providerSlug: string, @Param('id') id: string) {
    try {
      const parsedId = this.parseOptionalId(id, 'id');
      if (!parsedId) throw new BadRequestException('Parametro id invalido');
      const row = await this.serviceOrdersService.findOnePublic(providerSlug, parsedId);
      return sanitizeServiceOrderPublic(row);
    } catch (error) {
      this.handleError(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Abrir ocorrencia e ordem de servico',
    description: 'Cria a ocorrencia presencial e a OS ligada a ela, como na aba Ocorrencias.',
  })
  @ApiResponse({ status: 201, description: 'OS criada junto com a ocorrencia.', content: jsonExample(SERVICE_ORDER) })
  @ApiResponse({ status: 404, description: 'Contrato nao encontrado' })
  async create(
    @ApiProviderSlug() providerSlug: string,
    @Body() body: PublicCreateServiceOrderDto,
  ) {
    try {
      const contract = await this.occurrencesService.getContractData(providerSlug, body.contract_id);
      if (Number(contract.client_id) !== Number(body.client_id)) {
        throw new NotFoundException('Contrato nao encontrado');
      }

      const occurrence = await this.occurrencesService.create(
        providerSlug,
        body.contract_id,
        {
          title: body.title,
          description: body.description,
          type: 'presential',
        },
      );

      const created = await this.serviceOrdersService.create(
        providerSlug,
        occurrence.id,
        {
          contractId: body.contract_id,
          reason: body.reason || 'Corretiva',
          complaint: body.description,
          technicianId: body.technician_id,
          scheduledAt: body.scheduled_at,
        },
      );

      const order = await this.serviceOrdersService.findOnePublic(providerSlug, Number(created.id));
      return sanitizeServiceOrderPublic(order);
    } catch (error) {
      this.handleError(error);
    }
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualizar ordem de servico' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'OS atualizada.', content: jsonExample(SERVICE_ORDER) })
  @ApiResponse({ status: 404, description: 'Ordem de servico nao encontrada' })
  async update(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
    @Body() body: PublicUpdateServiceOrderDto,
  ) {
    try {
      const parsedId = this.parseOptionalId(id, 'id');
      if (!parsedId) throw new BadRequestException('Parametro id invalido');
      const dto: UpdateOccurrenceServiceOrderDto = {
        status: body.status,
        reason: body.reason,
        complaint: body.complaint,
        technicianId: body.technician_id !== undefined ? String(body.technician_id) : undefined,
        scheduledAt: body.scheduled_at,
      };
      const hasChange = Object.values(dto).some((value) => value !== undefined);
      if (!hasChange) throw new BadRequestException('Informe ao menos um campo para atualizar');
      await this.serviceOrdersService.update(providerSlug, parsedId, dto);
      const order = await this.serviceOrdersService.findOnePublic(providerSlug, parsedId);
      return sanitizeServiceOrderPublic(order);
    } catch (error) {
      this.handleError(error);
    }
  }
}
