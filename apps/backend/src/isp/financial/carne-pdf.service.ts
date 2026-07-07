import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PdfService } from '../../shared/pdf/pdf.service';
import { CarneService } from './carne.service';
import {
  buildInternalBoletoPageInner,
  escHtml,
  formatMoneyBr,
  resolveImageSrc,
  InternalBoletoPdfData,
} from '../gateways/internal/internal-boleto-pdf-html.util';

type CarnePrintData = Awaited<ReturnType<CarneService['getCarnePrintData']>>;

@Injectable()
export class CarnePdfService {
  private readonly logger = new Logger(CarnePdfService.name);

  constructor(
    private readonly carneService: CarneService,
    private readonly pdfService: PdfService,
  ) {}

  private buildCoverSection(cover: CarnePrintData['cover']): string {
    const displayName = escHtml(cover.provider_trade_name || cover.provider_name || 'Provedor');
    const logoSrc = resolveImageSrc(cover.provider_logo);
    const logoImg = logoSrc
      ? `<img src="${logoSrc}" alt="Logo" style="height:60px;margin-bottom:16px;object-fit:contain" />`
      : '';

    const rows = [
      ['Cliente', cover.client_name],
      ['CPF/CNPJ', cover.client_document],
      [
        'Endereco',
        cover.client_address
          ? `${cover.client_address}${cover.client_number ? `, ${cover.client_number}` : ''}`
          : '',
      ],
      ['Bairro', cover.client_neighborhood],
      [
        'Cidade/UF',
        cover.client_city ? `${cover.client_city} - ${cover.client_state || ''}` : '',
      ],
      ['CEP', cover.client_zip],
    ]
      .map(
        ([label, value]) =>
          `<div style="display:flex;gap:8px;border-bottom:0.5px solid #eee;padding:6px 0;font-size:13px">
            <span style="color:#555;width:100px">${escHtml(label)}:</span>
            <span style="font-weight:500">${escHtml(value || '—')}</span>
          </div>`,
      )
      .join('');

    const summary = [
      ['Plano', cover.plan_name],
      ['Valor mensal', formatMoneyBr(cover.monthly_amount)],
      ['Vencimento', `Todo dia ${cover.due_day}`],
      ['Total de parcelas', `${cover.months} parcelas`],
      ['Valor total', formatMoneyBr(cover.total_value)],
    ]
      .map(
        ([label, value]) =>
          `<div style="display:flex;justify-content:space-between;border-bottom:0.5px solid #e5e7eb;padding:6px 0;font-size:13px">
            <span style="color:#555">${escHtml(label)}</span><span style="font-weight:500">${escHtml(value)}</span>
          </div>`,
      )
      .join('');

    const propNote = cover.is_proportional
      ? '<div style="color:#ca8a04;margin-bottom:8px">* Primeira parcela proporcional ao periodo de ativacao</div>'
      : '';

    return `
      <section class="cover-section">
        <div style="font-family:Arial,sans-serif;padding:32px;max-width:600px;color:#111">
          ${logoImg}
          <div style="font-size:18px;font-weight:bold;color:#DC2626">${displayName}</div>
          <div style="font-size:12px;color:#555;margin-bottom:24px">
            ${cover.provider_cnpj ? `CNPJ: ${escHtml(cover.provider_cnpj)}` : ''}
            ${cover.provider_cnpj && cover.provider_phone ? ' · ' : ''}
            ${cover.provider_phone ? `Tel: ${escHtml(cover.provider_phone)}` : ''}
          </div>
          <div style="font-size:16px;font-weight:bold;text-align:center;border-top:2px solid #DC2626;border-bottom:2px solid #DC2626;padding:12px 0;margin-bottom:24px;letter-spacing:2px">
            CARNE DE PAGAMENTO
          </div>
          <div style="margin-bottom:24px">${rows}</div>
          <div style="background:#f8f9fa;border-radius:8px;padding:16px;margin-bottom:24px">${summary}</div>
          <div style="font-size:12px;color:#555;text-align:center">
            ${propNote}
            Emitido em: ${new Date().toLocaleDateString('pt-BR')}
          </div>
        </div>
      </section>`;
  }

  private buildHtml(data: CarnePrintData): string {
    const cover = data.cover;
    const clientAddress = [
      cover.client_address,
      cover.client_number,
      cover.client_neighborhood,
      cover.client_city,
      cover.client_state,
      cover.client_zip,
    ]
      .filter(Boolean)
      .join(', ') || undefined;

    const boletoSections = data.parcelas
      .map((parcela, idx) => {
        const boletoData: InternalBoletoPdfData = {
          client_name: cover.client_name,
          client_document: cover.client_document,
          client_address: clientAddress,
          plan_name: cover.plan_name,
          description:
            parcela.description || `Parcela ${parcela.numero ?? idx + 1}`,
          amount: parcela.amount,
          due_date: parcela.due_date,
          fine_percent: cover.fine_percent ?? 2,
          daily_interest_percent: cover.daily_interest_percent ?? 0.033,
          pix_qrcode: parcela.pix_qrcode,
          pix_qrcode_image: parcela.pix_qrcode_image,
          provider_trade_name: cover.provider_trade_name,
          provider_name: cover.provider_name,
          provider_cnpj: cover.provider_cnpj,
          provider_phone: cover.provider_phone,
          provider_logo: cover.provider_logo,
        };

        return `<section class="boleto-section">${buildInternalBoletoPageInner(boletoData)}</section>`;
      })
      .join('');

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <style>
    @page cover-page { size: A4 portrait; margin: 12mm; }
    @page boleto-page { size: 20cm 8cm; margin: 0; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; font-family: Arial, sans-serif; color: #000; }
    .cover-section { page: cover-page; page-break-after: always; }
    .boleto-section {
      page: boleto-page;
      page-break-after: always;
      font-size: 9px;
      line-height: 1.35;
    }
    .boleto-section:last-child { page-break-after: auto; }
  </style>
</head>
<body>
  ${this.buildCoverSection(cover)}
  ${boletoSections}
</body>
</html>`;
  }

  async generatePdf(
    slug: string,
    contractId: number,
  ): Promise<{ buffer: Buffer; filename: string }> {
    try {
      const data = await this.carneService.getCarnePrintData(slug, contractId);
      const html = this.buildHtml(data);
      const buffer = await this.pdfService.htmlToPdfSized(html, {
        preferCSSPageSize: true,
        margin: { top: '0', bottom: '0', left: '0', right: '0' },
      });
      const filename = `carne-contrato-${contractId}.pdf`;
      return { buffer, filename };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Falha ao gerar PDF do carne (contract=${contractId}): ${message}`,
      );
      throw new BadRequestException(`Falha ao gerar PDF do carne: ${message}`);
    }
  }
}
