import { Injectable, Logger } from '@nestjs/common';
import { HybridBoletoPdfService } from '../gateways/internal/hybrid-boleto-pdf.service';
import {
  boletoPdfLabelForTemplate,
  messagingAppBaseUrl,
  resolvePublicAssetUrl,
  toEvolutionCompatibleMedia,
} from './messaging-app-url.util';

export type InvoiceBoletoMedia = {
  link: string;
  pdf: string;
  pdfTemplate: string;
  fileName: string;
  mimetype: string;
};

@Injectable()
export class MessagingInvoiceBoletoService {
  private readonly logger = new Logger(MessagingInvoiceBoletoService.name);

  constructor(private readonly hybridBoletoPdfService: HybridBoletoPdfService) {}

  async resolveForInvoice(
    slug: string,
    invoice: {
      invoice_id: number;
      client_id: number;
      gateway?: string | null;
      boleto_link?: string | null;
      boleto_pdf?: string | null;
    },
  ): Promise<InvoiceBoletoMedia> {
    let link = resolvePublicAssetUrl(invoice.boleto_link);
    let pdf = resolvePublicAssetUrl(invoice.boleto_pdf);

    const gateway = String(invoice.gateway ?? '').trim().toLowerCase();

    if (!pdf && (!gateway || gateway === 'internal')) {
      try {
        const { buffer } = await this.hybridBoletoPdfService.generatePdf(
          slug,
          String(invoice.invoice_id),
        );
        // Evolution exige base64 puro — sem prefixo data:application/pdf;base64,
        pdf = buffer.toString('base64');
      } catch (err: any) {
        this.logger.warn(
          `${slug}: fatura #${invoice.invoice_id} sem PDF — falha ao gerar boleto hibrido: ${err?.message || err}`,
        );
      }
    }

    pdf = toEvolutionCompatibleMedia(pdf);

    if (!link) {
      link = `${messagingAppBaseUrl()}/${slug}/central/faturas`;
    }

    return {
      link,
      pdf,
      pdfTemplate: boletoPdfLabelForTemplate(pdf),
      fileName: pdf ? `fatura-${invoice.invoice_id}.pdf` : '',
      mimetype: pdf ? 'application/pdf' : '',
    };
  }
}
