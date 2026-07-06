import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { join, extname } from 'path';
import { PdfService } from '../../../shared/pdf/pdf.service';
import { getProvixRoot } from '../../../common/paths';
import { HybridBoletoService } from './hybrid-boleto.service';

type HybridBoletoData = Awaited<ReturnType<HybridBoletoService['generate']>>;

function escHtml(value: unknown): string {
  if (value == null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMoney(v: number): string {
  return `R$ ${parseFloat(String(v)).toFixed(2).replace('.', ',')}`;
}

function formatDate(d: string): string {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return escHtml(d);
  return date.toLocaleDateString('pt-BR');
}

@Injectable()
export class HybridBoletoPdfService {
  private readonly logger = new Logger(HybridBoletoPdfService.name);

  constructor(
    private readonly hybridBoletoService: HybridBoletoService,
    private readonly pdfService: PdfService,
  ) {}

  private resolveImageSrc(src?: string): string {
    if (!src) return '';
    if (src.startsWith('data:') || src.startsWith('http://') || src.startsWith('https://')) {
      return src;
    }

    const rel = src.startsWith('/') ? src.slice(1) : src;
    const filePath = join(getProvixRoot(), rel);
    if (existsSync(filePath)) {
      const buf = readFileSync(filePath);
      const ext = extname(filePath).toLowerCase();
      const mime =
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return `data:${mime};base64,${buf.toString('base64')}`;
    }

    const base = (process.env.API_BASE_URL || 'https://app.provixisp.com.br/api').replace(
      /\/api\/?$/,
      '',
    );
    return `${base}${src.startsWith('/') ? src : `/${src}`}`;
  }

  private buildHtml(data: HybridBoletoData): string {
    const displayName = escHtml(data.provider_trade_name || data.provider_name || 'Provedor');
    const logoSrc = this.resolveImageSrc(data.provider_logo);
    const logoImg = logoSrc
      ? `<img src="${logoSrc}" alt="Logo" style="max-height:32px;max-width:52px;object-fit:contain;flex-shrink:0" />`
      : '';

    const discountBlock =
      data.early_payment_discount && data.early_payment_discount > 0
        ? `<div style="font-size:8px">
            Desconto: ${escHtml(formatMoney(data.early_payment_discount))}
            ${
              data.amount_with_discount != null
                ? ` · Com desc.: ${escHtml(formatMoney(data.amount_with_discount))}`
                : ''
            }
          </div>`
        : '';

    const qrSrc = this.resolveImageSrc(data.pix_qrcode_image);
    const qrImg = qrSrc
      ? `<img src="${qrSrc}" alt="QR Code PIX" style="width:72px;height:72px" />`
      : '';

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: 20cm 8cm; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: 20cm; height: 8cm; }
    body { font-family: Arial, sans-serif; font-size: 9px; line-height: 1.35; color: #000; }
  </style>
</head>
<body>
  <div style="width:20cm;height:8cm;padding:4mm;display:flex;flex-direction:column;">
    <div style="display:flex;align-items:center;gap:8px;">
      ${logoImg}
      <div>
        <div style="font-size:12px;font-weight:bold;line-height:1.2">${displayName}</div>
        <div style="font-size:9px;line-height:1.3">
          ${data.provider_cnpj ? `CNPJ: ${escHtml(data.provider_cnpj)}` : ''}
          ${data.provider_cnpj && data.provider_phone ? ' · ' : ''}
          ${data.provider_phone ? `Tel: ${escHtml(data.provider_phone)}` : ''}
        </div>
      </div>
    </div>
    <div style="border-top:1.5px solid #333;margin-bottom:4px"></div>

    <div style="display:flex;gap:16px;flex:1;align-items:stretch;">
      <div style="flex:1.7;font-size:9px;line-height:1.5;">
        <div style="font-size:9px;font-weight:bold;margin-bottom:3px;">BOLETO DE COBRANCA</div>
        <div><strong>Cliente:</strong> ${escHtml(data.client_name)}</div>
        ${data.client_document ? `<div><strong>CPF/CNPJ:</strong> ${escHtml(data.client_document)}</div>` : ''}
        <div><strong>Plano:</strong> ${escHtml(data.plan_name)}</div>
        ${data.client_address ? `<div><strong>Endereco:</strong> ${escHtml(data.client_address)}</div>` : ''}
        <div><strong>Ref:</strong> ${escHtml(data.description)}</div>
        <div style="color:#555;">
          Multa ${escHtml(data.fine_percent)}% + Juros ${escHtml(data.daily_interest_percent)}% a.d. apos vencimento
        </div>
      </div>

      <div style="width:130px;flex-shrink:0;text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
        <div style="font-size:16px;font-weight:bold;">${escHtml(formatMoney(data.amount))}</div>
        <div style="font-size:9px;">
          <strong>Vencimento:</strong><br />${formatDate(data.due_date)}
        </div>
        ${discountBlock}
        <div style="border:1px solid #ddd;border-radius:4px;padding:5px;text-align:center;margin-top:2px;">
          ${qrImg}
          <div style="font-size:6px;font-weight:bold;margin-top:3px;">PAGUE COM PIX</div>
        </div>
      </div>
    </div>

    <div>
      <div style="font-size:8px;font-weight:bold;margin-bottom:2px;">Copia e cola:</div>
      <div style="font-size:7px;word-break:break-all;font-family:monospace;background:#f9f9f9;padding:4px;border:1px solid #ddd;">
        ${escHtml(data.pix_qrcode || '—')}
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  async generatePdf(
    slug: string,
    invoiceId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    try {
      const data = await this.hybridBoletoService.generate(slug, invoiceId);
      const html = this.buildHtml(data);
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
