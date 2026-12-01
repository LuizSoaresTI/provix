import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MessagingInvoiceBoletoService } from './messaging-invoice-boleto.service';
import { MessagingSenderService } from './messaging-sender.service';
import { fillMessageTemplate } from './messaging-template.util';

type InvoiceSendRow = {
  invoice_id: number;
  contract_id: number;
  client_id: number;
  due_date: string | Date;
  total: string | number;
  status: string;
  boleto_link: string | null;
  boleto_pdf: string | null;
  gateway: string | null;
  client_name: string | null;
  phone: string | null;
  whatsapp: string | null;
  messaging_disabled: number | null;
};

type DefaultMessagingConfig = {
  id: number;
  channel: string;
  driver: string;
  apelido: string | null;
};

const MESSAGE_TEMPLATE =
  'Ola {{cliente}}, segue a fatura #{{invoice_id}} (venc. {{vencimento}}, {{valor}}).';

const DEDUP_WINDOW_MINUTES = 5;

@Injectable()
export class MessagingSendInvoiceService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly messagingInvoiceBoletoService: MessagingInvoiceBoletoService,
    private readonly messagingSenderService: MessagingSenderService,
  ) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  async sendInvoicePdf(
    slug: string,
    invoiceId: number,
    options?: { force?: boolean },
  ) {
    const invoice = await this.loadInvoice(slug, invoiceId);
    if (!invoice) {
      throw new NotFoundException('Fatura nao encontrada');
    }

    if (invoice.status === 'cancelled') {
      throw new BadRequestException('Nao e possivel enviar PDF de fatura cancelada');
    }

    if (Number(invoice.messaging_disabled) === 1) {
      throw new BadRequestException(
        'Mensageria desabilitada para o contrato desta fatura',
      );
    }

    const force = !!options?.force;
    if (!force) {
      const recent = await this.findRecentManualSend(slug, invoiceId);
      if (recent) {
        return {
          alreadySent: true as const,
          alreadySentAt: recent.created_at,
        };
      }
    }

    const destination = this.resolveDestination(invoice);
    if (!destination) {
      throw new BadRequestException(
        'Cliente sem telefone/whatsapp cadastrado para envio',
      );
    }

    const config = await this.findDefaultBillingConfig(slug);
    if (!config) {
      throw new BadRequestException(
        'Nenhuma conta de mensageria padrao ativa com proposito de cobranca',
      );
    }

    if (config.driver === 'rd_nexus') {
      throw new BadRequestException(
        'A conta padrao e Chat RD-Nexus. O boleto segue pelo link dentro do modelo do aviso ({link_cobranca}). Essa conta nao recebe o arquivo PDF.',
      );
    }

    const media = await this.messagingInvoiceBoletoService.resolveForInvoice(
      slug,
      {
        invoice_id: invoice.invoice_id,
        client_id: invoice.client_id,
        gateway: invoice.gateway,
        boleto_link: invoice.boleto_link,
        boleto_pdf: invoice.boleto_pdf,
      },
    );

    const pdf = String(media.pdf ?? '').trim();
    if (!pdf) {
      throw new BadRequestException(
        'Nao foi possivel gerar ou localizar o PDF desta fatura',
      );
    }

    const message = fillMessageTemplate(MESSAGE_TEMPLATE, {
      cliente: invoice.client_name || '',
      invoice_id: String(invoice.invoice_id),
      vencimento: this.formatDateBr(invoice.due_date),
      valor: this.formatCurrency(invoice.total),
    });

    const result = await this.messagingSenderService.sendMessage(slug, config.id, {
      to: destination,
      message,
      contractId: invoice.contract_id,
      invoiceId: invoice.invoice_id,
      clientId: invoice.client_id,
      link: media.link,
      pdf,
      fileName: media.fileName,
      mimetype: media.mimetype,
      purpose: 'manual_invoice_pdf',
    });

    return {
      alreadySent: false as const,
      success: result.success,
      channel: config.channel,
      apelido: config.apelido,
      logId: result.logId,
      status: result.status,
      message: result.message,
      providerResponse: result.providerResponse,
    };
  }

  private async findRecentManualSend(
    slug: string,
    invoiceId: number,
  ): Promise<{ created_at: Date | string } | null> {
    const [row] = await this.dataSource.query(
      `
      SELECT created_at
      FROM \`${this.schema(slug)}\`.messaging_logs
      WHERE invoice_id = ?
        AND purpose = 'manual_invoice_pdf'
        AND status = 'sent'
        AND created_at >= DATE_SUB(NOW(), INTERVAL ? MINUTE)
      ORDER BY created_at DESC
      LIMIT 1
    `,
      [invoiceId, DEDUP_WINDOW_MINUTES],
    );
    return row ?? null;
  }

  private async loadInvoice(
    slug: string,
    invoiceId: number,
  ): Promise<InvoiceSendRow | null> {
    const [row] = await this.dataSource.query(
      `
      SELECT
        i.id AS invoice_id,
        i.contract_id,
        i.client_id,
        i.due_date,
        i.total,
        i.status,
        i.boleto_link,
        i.boleto_pdf,
        i.gateway,
        cl.name AS client_name,
        cl.phone,
        cl.whatsapp,
        c.messaging_disabled
      FROM \`${this.schema(slug)}\`.invoices i
      JOIN \`${this.schema(slug)}\`.contracts c ON c.id = i.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = c.client_id
      WHERE i.id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    return row ?? null;
  }

  private async findDefaultBillingConfig(
    slug: string,
  ): Promise<DefaultMessagingConfig | null> {
    const [row] = await this.dataSource.query(
      `
      SELECT id, channel, driver, apelido
      FROM \`${this.schema(slug)}\`.messaging_configs
      WHERE active = 1
        AND deleted_at IS NULL
        AND purpose_billing = 1
        AND is_default = 1
      ORDER BY (channel = 'whatsapp') DESC, id ASC
      LIMIT 1
    `,
    );
    return row ?? null;
  }

  private resolveDestination(invoice: InvoiceSendRow): string | null {
    const phone = String(invoice.phone ?? '').trim();
    if (phone) {
      return phone;
    }
    const whatsapp = String(invoice.whatsapp ?? '').trim();
    return whatsapp || null;
  }

  private formatCurrency(value: string | number): string {
    const num = Number(value ?? 0);
    return `R$ ${num.toFixed(2).replace('.', ',')}`;
  }

  private formatDateBr(value: string | Date): string {
    if (!value) {
      return '';
    }
    if (value instanceof Date) {
      const d = String(value.getDate()).padStart(2, '0');
      const m = String(value.getMonth() + 1).padStart(2, '0');
      const y = value.getFullYear();
      return `${d}/${m}/${y}`;
    }
    const raw = String(value).slice(0, 10);
    const [y, m, d] = raw.split('-');
    if (!y || !m || !d) {
      return raw;
    }
    return `${d}/${m}/${y}`;
  }
}
