import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  Param,
  ParseIntPipe,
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
import { PaymentPromisesService } from '../../isp/payment-promises/payment-promises.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { isTableNotFoundError } from '../common/mysql-errors.util';
import { jsonExample, PAYMENT_PROMISE, PAYMENT_PROMISE_PAGE } from '../common/public-api.examples';
import { sanitizePaymentPromisePublic } from '../common/public-api.mapper';
import { PublicCreatePaymentPromiseDto } from './dto/public-create-payment-promise.dto';

const PROMISE_STATUS = ['active', 'fulfilled', 'expired', 'cancelled'] as const;
const API_ACTOR = { name: 'API publica' };

@ApiTags('Promessas de pagamento')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({ description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota' })
@Controller('v1/payment-promises')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicPaymentPromisesController {
  constructor(private readonly paymentPromisesService: PaymentPromisesService) {}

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

  private assertCalendarDate(value: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) throw new BadRequestException('Parametro promised_date invalido');
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      throw new BadRequestException('Parametro promised_date invalido');
    }
  }

  private handleError(error: unknown): never {
    if (isTableNotFoundError(error)) {
      throw new ServiceUnavailableException('Modulo de promessas de pagamento indisponivel neste ambiente');
    }
    if (
      error instanceof BadRequestException ||
      error instanceof NotFoundException ||
      error instanceof ConflictException ||
      error instanceof HttpException
    ) {
      throw error;
    }
    throw new InternalServerErrorException('Erro ao processar promessas de pagamento');
  }

  @Get()
  @ApiOperation({
    summary: 'Listar promessas de pagamento',
    description: 'Mesmas promessas do painel. O provedor vem da chave de API.',
  })
  @ApiQuery({ name: 'client_id', required: false })
  @ApiQuery({ name: 'contract_id', required: false })
  @ApiQuery({ name: 'invoice_id', required: false })
  @ApiQuery({ name: 'status', required: false, enum: PROMISE_STATUS })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({
    status: 200,
    description: 'Envelope data, total, page, limit, total_pages.',
    content: jsonExample(PAYMENT_PROMISE_PAGE),
  })
  async findAll(
    @ApiProviderSlug() providerSlug: string,
    @Query('client_id') clientId?: string,
    @Query('contract_id') contractId?: string,
    @Query('invoice_id') invoiceId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      if (status && !PROMISE_STATUS.includes(status as (typeof PROMISE_STATUS)[number])) {
        throw new BadRequestException('Parametro status invalido');
      }
      const pagination = this.parsePagination(page, limit);
      const report = await this.paymentPromisesService.findAllPublic(providerSlug, {
        clientId: this.parseOptionalId(clientId, 'client_id'),
        contractId: this.parseOptionalId(contractId, 'contract_id'),
        invoiceId: this.parseOptionalId(invoiceId, 'invoice_id'),
        status,
        page: pagination.page,
        limit: pagination.limit,
      });
      return {
        data: report.data.map((row: Record<string, unknown>) => sanitizePaymentPromisePublic(row)),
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
  @ApiOperation({ summary: 'Consultar promessa de pagamento' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'Promessa de pagamento.', content: jsonExample(PAYMENT_PROMISE) })
  @ApiResponse({ status: 404, description: 'Promessa nao encontrada' })
  async findOne(@ApiProviderSlug() providerSlug: string, @Param('id', ParseIntPipe) id: number) {
    try {
      const row = await this.paymentPromisesService.findOnePublic(providerSlug, id);
      return sanitizePaymentPromisePublic(row);
    } catch (error) {
      this.handleError(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Criar promessa de pagamento',
    description:
      'Usa a mesma regra do painel. Os dias da promessa contam depois da tolerancia de bloqueio da primeira conta portadora ativa. Recusa fatura com 30 dias ou mais de atraso, mais de uma fatura vencida em aberto, ou quantidade de promessas esgotada. Contrato suspenso e liberado somente quando a promessa e aceita.',
  })
  @ApiResponse({ status: 201, description: 'Promessa criada. contract_released indica se o contrato foi liberado.', content: jsonExample(PAYMENT_PROMISE) })
  async create(
    @ApiProviderSlug() providerSlug: string,
    @Body() body: PublicCreatePaymentPromiseDto,
  ) {
    try {
      this.assertCalendarDate(body.promised_date);
      const created = await this.paymentPromisesService.create(
        providerSlug,
        { invoice_id: body.invoice_id, promised_date: body.promised_date },
        API_ACTOR,
      );
      const row = await this.paymentPromisesService.findOnePublic(providerSlug, created.id);
      return sanitizePaymentPromisePublic({
        ...row,
        contract_released: created.contract_released,
        mikrotik_warning: created.mikrotikWarning,
      });
    } catch (error) {
      this.handleError(error);
    }
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Cancelar promessa de pagamento',
    description: 'So cancela promessa ativa. Se a fatura continuar em atraso, o contrato volta a ser bloqueado.',
  })
  @ApiParam({ name: 'id' })
  @ApiResponse({
    status: 200,
    description: 'Promessa cancelada. contract_reblocked indica se o contrato voltou a ser bloqueado.',
    content: jsonExample({ ...PAYMENT_PROMISE, status: 'cancelled', contract_released: false, contract_reblocked: true, cancelled_at: '2026-10-23T12:00:00.000Z' }),
  })
  async cancel(@ApiProviderSlug() providerSlug: string, @Param('id', ParseIntPipe) id: number) {
    try {
      const cancelled = await this.paymentPromisesService.cancel(providerSlug, id, API_ACTOR);
      const row = await this.paymentPromisesService.findOnePublic(providerSlug, id);
      return sanitizePaymentPromisePublic({
        ...row,
        contract_reblocked: cancelled.contract_reblocked,
        mikrotik_warning: cancelled.mikrotikWarning,
      });
    } catch (error) {
      this.handleError(error);
    }
  }
}
