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
  HttpException,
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
import { InvoicesService } from '../../isp/invoices/invoices.service';
import { InternalBillingService } from '../../isp/gateways/internal/internal-billing.service';
import { ClientsService } from '../../isp/clients/clients.service';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import {
  sanitizeInvoiceDetail,
  sanitizeInvoicesList,
} from '../common/public-api.mapper';
import { PublicPayInvoiceDto } from './dto/public-pay-invoice.dto';
import { PayInvoiceDto } from '../../isp/invoices/dto/pay-invoice.dto';

@ApiTags('Faturas')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({
  description: 'Limite de 60 req/min por IP excedido',
})
@Controller('v1')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicInvoicesController {
  constructor(
    private readonly invoicesService: InvoicesService,
    private readonly internalBillingService: InternalBillingService,
    private readonly clientsService: ClientsService,
  ) {}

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

  private toPayInvoiceDto(dto: PublicPayInvoiceDto): PayInvoiceDto {
    return {
      paidAt: dto.paid_at,
      paymentMethod: dto.payment_method,
      notes: dto.notes,
    };
  }

  @Get('clients/:clientId/invoices')
  @ApiOperation({
    summary: 'Listar faturas do cliente',
    description: 'Array (sem envelope de paginacao).',
  })
  @ApiParam({ name: 'clientId', description: 'ID do cliente' })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['pending', 'paid', 'overdue', 'cancelled'],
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
      'Array: id, contract_id, client_id, reference_month, amount, discount, fine, interest, total, status, due_date, paid_at, payment_method, gateway, created_at.',
  })
  @ApiResponse({ status: 404, description: 'Cliente nao encontrado' })
  async findByClient(
    @ApiProviderSlug() providerSlug: string,
    @Param('clientId') clientId: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      if (
        status &&
        !['pending', 'paid', 'overdue', 'cancelled'].includes(status)
      ) {
        throw new BadRequestException('Parametro status invalido');
      }

      await this.clientsService.findOne(providerSlug, clientId);
      const pagination = this.parsePagination(page, limit);
      const invoices = await this.invoicesService.findAllPublicByClient(
        providerSlug,
        clientId,
        {
          status,
          page: pagination.page,
          limit: pagination.limit,
        },
      );
      return sanitizeInvoicesList(invoices);
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) {
        throw error;
      }
      throw new InternalServerErrorException('Erro ao listar faturas do cliente');
    }
  }

  @Get('invoices/:id')
  @ApiOperation({ summary: 'Buscar fatura por ID' })
  @ApiParam({ name: 'id', description: 'ID da fatura' })
  @ApiResponse({
    status: 200,
    description: 'Campos da lista + pix_qrcode. Omite pix_qrcode_image e gateway_charge_id.',
  })
  @ApiResponse({ status: 404, description: 'Fatura nao encontrada' })
  async findOne(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
  ) {
    try {
      const invoice = await this.invoicesService.findOnePublic(providerSlug, id);
      return sanitizeInvoiceDetail(invoice);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException('Erro ao buscar fatura');
    }
  }

  @Post('invoices/:id/pay')
  @ApiOperation({ summary: 'Baixar fatura (pagamento manual)' })
  @ApiParam({ name: 'id', description: 'ID da fatura' })
  @ApiResponse({
    status: 201,
    description: 'Fatura baixada. Mesma allow-list do detalhe (status paid).',
  })
  @ApiResponse({ status: 404, description: 'Fatura nao encontrada' })
  async pay(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
    @Body() dto: PublicPayInvoiceDto,
  ) {
    try {
      const invoice = await this.invoicesService.payInvoice(
        providerSlug,
        id as unknown as number,
        this.toPayInvoiceDto(dto),
        { userName: 'API Key' },
      );
      return sanitizeInvoiceDetail(invoice);
    } catch (error) {
      throw error;
    }
  }

  @Get('invoices/:id/pix')
  @ApiOperation({
    summary: 'Obter PIX da fatura',
    description: 'Gera ou recupera PIX estatico do Gateway Interno.',
  })
  @ApiParam({ name: 'id', description: 'ID da fatura' })
  @ApiResponse({
    status: 200,
    description:
      '{ qrcode, qrcode_image, tx_id, merchant_name, valor, manual_settlement }',
  })
  @ApiResponse({ status: 404, description: 'Fatura nao encontrada' })
  @ApiResponse({
    status: 424,
    description: 'Gateway Interno nao configurado para este provedor',
  })
  async getPix(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
  ) {
    try {
      const invoice = await this.invoicesService.findOnePublicWithPixImage(
        providerSlug,
        id,
      );

      if (invoice.pix_qrcode) {
        let merchantName = '';
        try {
          const config = await this.internalBillingService.getConfig(providerSlug);
          merchantName = config?.merchant_name || '';
        } catch {
          merchantName = '';
        }

        const valor = parseFloat(invoice.total ?? invoice.amount ?? 0).toFixed(2);
        return {
          qrcode: invoice.pix_qrcode,
          qrcode_image: invoice.pix_qrcode_image,
          tx_id: invoice.gateway_charge_id || null,
          merchant_name: merchantName,
          valor,
          manual_settlement: true,
        };
      }

      let config;
      try {
        config = await this.internalBillingService.getConfig(providerSlug);
      } catch {
        config = null;
      }

      if (!config) {
        throw new HttpException(
          'Gateway Interno nao configurado para este provedor — configure em Configuracoes > Gateway de Pagamento',
          HttpStatus.FAILED_DEPENDENCY,
        );
      }

      try {
        const pix = await this.internalBillingService.generatePix(providerSlug, String(id));
        return {
          qrcode: pix.qrcode,
          qrcode_image: pix.qrcode_image,
          tx_id: pix.tx_id,
          merchant_name: pix.merchant_name,
          valor: pix.valor,
          manual_settlement: pix.manual_settlement,
        };
      } catch (error) {
        if (error instanceof BadRequestException) {
          if (
            typeof error.message === 'string' &&
            error.message.includes('nao configurada')
          ) {
            throw new HttpException(
              'Gateway Interno nao configurado para este provedor — configure em Configuracoes > Gateway de Pagamento',
              HttpStatus.FAILED_DEPENDENCY,
            );
          }
          throw error;
        }
        throw new InternalServerErrorException('Erro ao gerar PIX para a fatura');
      }
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof HttpException
      ) {
        throw error;
      }
      throw new InternalServerErrorException('Erro ao recuperar PIX da fatura');
    }
  }
}
