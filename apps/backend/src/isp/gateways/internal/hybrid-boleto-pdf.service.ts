import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PdfService } from '../../../shared/pdf/pdf.service';
import { HybridBoletoService } from './hybrid-boleto.service';
import { buildInternalBoletoSinglePageHtml } from './internal-boleto-pdf-html.util';

@Injectable()
export class HybridBoletoPdfService {
  private readonly logger = new Logger(HybridBoletoPdfService.name);

  constructor(
    private readonly hybridBoletoService: HybridBoletoService,
    private readonly pdfService: PdfService,
  ) {}

  async generatePdf(
    slug: string,
    invoiceId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    try {
      const data = await this.hybridBoletoService.generate(slug, invoiceId);
      const html = buildInternalBoletoSinglePageHtml(data);
      const buffer = await this.pdfService.htmlToPdfSized(html, {
        width: '20cm',
        height: '8cm',
        margin: { top: '0', bottom: '0', left: '0', right: '0' },
      });
      const filename = `boleto-pix-${String(invoiceId).slice(0, 8)}.pdf`;
      return { buffer, filename };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Falha ao gerar PDF do boleto hibrido (invoice=${invoiceId}): ${message}`,
      );
      throw new BadRequestException(`Falha ao gerar PDF do boleto: ${message}`);
    }
  }
}
