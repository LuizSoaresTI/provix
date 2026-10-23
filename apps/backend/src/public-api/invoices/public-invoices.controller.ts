import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Res,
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
import { Response } from 'express';
import { InvoicesService } from '../../isp/invoices/invoices.service';
import { ClientBillingService } from '../../isp/clients/client-billing.service';
import { InternalBillingService } from '../../isp/gateways/internal/internal-billing.service';
import { ClientsService } from '../../isp/clients/clients.service';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import {
  INVOICE_DETAIL,
  INVOICE_ITEM,
  INVOICE_REPORT,
  PIX,
  jsonExample,
} from '../common/public-api.examples';
import {
  sanitizeInvoiceDetail,
  sanitizeInvoiceReportItem,
  sanitizeInvoicesList,
} from '../common/public-api.mapper';
import { PublicPayInvoiceDto } from './dto/public-pay-invoice.dto';
import { PayInvoiceDto } from '../../isp/invoices/dto/pay-invoice.dto';

@ApiTags('Faturas')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({
  description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota',
})
@Controller('v1')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicInvoicesController {
  constructor(
    private readonly invoicesService: InvoicesService,
    private readonly internalBillingService: InternalBillingService,
    private readonly clientsService: ClientsService,
    private readonly clientBillingService: ClientBillingService,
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

  private parseOptionalId(value: string | undefined, name: string) {
    if (value === undefined || value === '') return undefined;
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`Parametro ${name} invalido`);
    }
    const parsed = parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      throw new BadRequestException(`Parametro ${name} invalido`);
    }
    return parsed;
  }

  private parseCpfCnpj(value: string | undefined) {
    if (value === undefined || value.trim() === '') return undefined;
    const digits = value.replace(/\D/g, '');
    if (digits.length !== 11 && digits.length !== 14) {
      throw new BadRequestException('Parametro cpf_cnpj invalido');
    }
    return digits;
  }

  private parseGateway(value: string | undefined) {
    if (value === undefined || value.trim() === '') return undefined;
    const gateway = value.trim();
    if (gateway.length > 40 || !/^[a-z0-9_-]+$/i.test(gateway)) {
      throw new BadRequestException('Parametro gateway invalido');
    }
    return gateway;
  }

  private parseDateBound(from: string | undefined, to: string | undefined, name: string) {
    const start = from?.trim() || '';
    const end = to?.trim() || '';
    if (!start && !end) return { from: undefined, to: undefined };

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const chosenFrom = start || end;
    const chosenTo = end || start;
    if (!datePattern.test(chosenFrom) || !datePattern.test(chosenTo) || chosenFrom > chosenTo) {
      throw new BadRequestException(`Parametro ${name} invalido`);
    }
    return { from: chosenFrom, to: chosenTo };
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
    content: jsonExample([INVOICE_ITEM]),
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

  @Get('invoices')
  @ApiOperation({
    summary: 'Consultar faturas',
    description:
      'Consulta financeira do provedor da chave. Filtros opcionais combinam com AND. Uma data sozinha vale o dia inteiro.',
  })
  @ApiQuery({ name: 'id', required: false, description: 'ID da fatura' })
  @ApiQuery({ name: 'client_id', required: false, description: 'ID do cliente' })
  @ApiQuery({ name: 'contract_id', required: false, description: 'ID do contrato' })
  @ApiQuery({ name: 'cpf_cnpj', required: false, description: 'CPF ou CNPJ, com ou sem mascara' })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['pending', 'paid', 'overdue', 'cancelled', 'open'],
    description: 'open = pending e overdue',
  })
  @ApiQuery({ name: 'gateway', required: false, description: 'Gateway da fatura' })
  @ApiQuery({ name: 'due_date_from', required: false, description: 'Vencimento inicial AAAA-MM-DD' })
  @ApiQuery({ name: 'due_date_to', required: false, description: 'Vencimento final AAAA-MM-DD' })
  @ApiQuery({ name: 'paid_from', required: false, description: 'Pagamento inicial AAAA-MM-DD' })
  @ApiQuery({ name: 'paid_to', required: false, description: 'Pagamento final AAAA-MM-DD' })
  @ApiQuery({ name: 'cancelled_from', required: false, description: 'Cancelamento inicial AAAA-MM-DD' })
  @ApiQuery({ name: 'cancelled_to', required: false, description: 'Cancelamento final AAAA-MM-DD' })
  @ApiQuery({ name: 'agreement_from', required: false, description: 'Acordo gerado a partir de AAAA-MM-DD' })
  @ApiQuery({ name: 'agreement_to', required: false, description: 'Acordo gerado ate AAAA-MM-DD' })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['due_date', 'paid_at', 'created_at', 'cancelled_at', 'agreement_at', 'total', 'id'],
    description: 'Default due_date',
  })
  @ApiQuery({ name: 'order', required: false, enum: ['asc', 'desc'], description: 'Default asc' })
  @ApiQuery({ name: 'page', required: false, description: 'Default 1' })
  @ApiQuery({ name: 'limit', required: false, description: 'Default 20, max 100' })
  @ApiResponse({
    status: 200,
    description:
      'Envelope data, total, page, limit, total_pages. Cada item traz os campos da fatura, client_name, cpf_cnpj, cancelled_at e agreement_at.',
    content: jsonExample(INVOICE_REPORT),
  })
  async findReport(
    @ApiProviderSlug() providerSlug: string,
    @Query('id') id?: string,
    @Query('client_id') clientId?: string,
    @Query('contract_id') contractId?: string,
    @Query('cpf_cnpj') cpfCnpj?: string,
    @Query('status') status?: string,
    @Query('gateway') gateway?: string,
    @Query('due_date_from') dueFrom?: string,
    @Query('due_date_to') dueTo?: string,
    @Query('paid_from') paidFrom?: string,
    @Query('paid_to') paidTo?: string,
    @Query('cancelled_from') cancelledFrom?: string,
    @Query('cancelled_to') cancelledTo?: string,
    @Query('agreement_from') agreementFrom?: string,
    @Query('agreement_to') agreementTo?: string,
    @Query('sort') sort?: string,
    @Query('order') order?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      if (status && !['pending', 'paid', 'overdue', 'cancelled', 'open'].includes(status)) {
        throw new BadRequestException('Parametro status invalido');
      }

      const sortFields = ['due_date', 'paid_at', 'created_at', 'cancelled_at', 'agreement_at', 'total', 'id'] as const;
      const sortField = sort || 'due_date';
      if (!sortFields.includes(sortField as (typeof sortFields)[number])) {
        throw new BadRequestException('Parametro sort invalido');
      }

      const sortOrder = (order || 'asc').toLowerCase();
      if (sortOrder !== 'asc' && sortOrder !== 'desc') {
        throw new BadRequestException('Parametro order invalido');
      }

      const pagination = this.parsePagination(page, limit);
      const report = await this.invoicesService.findPublicReport(providerSlug, {
        id: this.parseOptionalId(id, 'id'),
        clientId: this.parseOptionalId(clientId, 'client_id'),
        contractId: this.parseOptionalId(contractId, 'contract_id'),
        cpfCnpj: this.parseCpfCnpj(cpfCnpj),
        status,
        gateway: this.parseGateway(gateway),
        dueFrom: this.parseDateBound(dueFrom, dueTo, 'due_date').from,
        dueTo: this.parseDateBound(dueFrom, dueTo, 'due_date').to,
        paidFrom: this.parseDateBound(paidFrom, paidTo, 'paid').from,
        paidTo: this.parseDateBound(paidFrom, paidTo, 'paid').to,
        cancelledFrom: this.parseDateBound(cancelledFrom, cancelledTo, 'cancelled').from,
        cancelledTo: this.parseDateBound(cancelledFrom, cancelledTo, 'cancelled').to,
        agreementFrom: this.parseDateBound(agreementFrom, agreementTo, 'agreement').from,
        agreementTo: this.parseDateBound(agreementFrom, agreementTo, 'agreement').to,
        page: pagination.page,
        limit: pagination.limit,
        sort: sortField as 'due_date' | 'paid_at' | 'created_at' | 'cancelled_at' | 'agreement_at' | 'total' | 'id',
        order: sortOrder === 'desc' ? 'DESC' : 'ASC',
      });

      return {
        data: report.data.map((invoice: Record<string, unknown>) => sanitizeInvoiceReportItem(invoice)),
        total: report.total,
        page: report.page,
        limit: report.limit,
        total_pages: report.total_pages,
      };
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) {
        throw error;
      }
      throw new InternalServerErrorException('Erro ao consultar faturas');
    }
  }

  @Get('invoices/:id')
  @ApiOperation({ summary: 'Buscar fatura por ID' })
  @ApiParam({ name: 'id', description: 'ID da fatura' })
  @ApiResponse({
    status: 200,
    description: 'Campos da lista + pix_qrcode. Omite pix_qrcode_image e gateway_charge_id.',
    content: jsonExample(INVOICE_DETAIL),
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

  @Get('invoices/:id/pdf')
  @ApiOperation({ summary: 'PDF do boleto' })
  @ApiParam({ name: 'id' })
  @ApiResponse({
    status: 200,
    description: 'Arquivo PDF do boleto.',
    content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
  })
  async pdf(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.clientBillingService.generateHybridBoletoPdf(
      providerSlug,
      id,
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Post('invoices/:id/pay')
  @ApiOperation({ summary: 'Baixar fatura (pagamento manual)' })
  @ApiParam({ name: 'id', description: 'ID da fatura' })
  @ApiResponse({
    status: 201,
    description: 'Fatura baixada. Mesma allow-list do detalhe (status paid).',
    content: jsonExample({ ...INVOICE_DETAIL, status: 'paid', paid_at: '2026-10-23T12:00:00.000Z', payment_method: 'pix' }),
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
    content: jsonExample(PIX),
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
