import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PdfService } from '../../shared/pdf/pdf.service';
import { SaasInternalBillingService } from './saas-internal-billing.service';
import { SaasInvoice } from '../saas-invoices/saas-invoice.entity';

function escHtml(value: unknown): string {
  if (value == null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBrl(amount: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(amount);
}

function formatDateBr(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return escHtml(dateStr);
  return d.toLocaleDateString('pt-BR');
}

function formatReferenceMonth(ref: string): string {
  if (!ref || !ref.includes('-')) return ref;
  const [year, month] = ref.split('-');
  return `${month}/${year}`;
}

@Injectable()
export class SaasBillingPdfService {
  private readonly logger = new Logger(SaasBillingPdfService.name);

  constructor(
    private readonly internalBillingService: SaasInternalBillingService,
    private readonly pdfService: PdfService,
  ) {}

  private buildHtml(
    invoice: SaasInvoice,
    pix: {
      qrcode: string;
      qrcode_image: string;
      tx_id: string;
      merchant_name: string;
      merchant_city: string;
      merchant_address?: string | null;
      pix_key: string;
      pix_key_type: string;
    },
    amount: number,
  ): string {
    const providerName = invoice.provider?.company_name || 'Provedor';
    const providerCnpj = invoice.provider?.cnpj || '';
    const providerSlug = invoice.provider?.slug || 'provedor';
    const nocDoc =
      pix.pix_key_type === 'cnpj'
        ? `CNPJ: ${escHtml(pix.pix_key)}`
        : `Chave PIX: ${escHtml(pix.pix_key)}`;

    const addressLine = pix.merchant_address?.trim()
      ? `<p>${escHtml(pix.merchant_address.trim())}</p>`
      : '';

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #111; margin: 0; padding: 0; }
    .header { border-bottom: 2px solid #DC2626; padding-bottom: 12px; margin-bottom: 20px; }
    .header h1 { margin: 0 0 4px; font-size: 18px; color: #DC2626; }
    .header p { margin: 2px 0; color: #444; }
    .section { margin-bottom: 18px; }
    .section h2 { font-size: 13px; margin: 0 0 8px; text-transform: uppercase; color: #333; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; }
    .label { color: #666; font-size: 10px; text-transform: uppercase; }
    .value { font-size: 13px; font-weight: 600; }
    .amount-box { background: #f9fafb; border: 1px solid #e5e7eb; padding: 12px; text-align: center; margin: 16px 0; }
    .amount-box .amount { font-size: 22px; font-weight: bold; color: #DC2626; }
    .qr-wrap { text-align: center; margin: 16px 0; }
    .qr-wrap img { width: 180px; height: 180px; }
    .pix-code { font-family: 'Courier New', Courier, monospace; font-size: 9px; word-break: break-all; background: #f3f4f6; padding: 10px; border: 1px solid #d1d5db; line-height: 1.4; }
    .instructions { background: #fffbeb; border: 1px solid #fcd34d; padding: 12px; font-size: 11px; line-height: 1.5; }
    .footer { margin-top: 24px; font-size: 9px; color: #888; text-align: center; border-top: 1px solid #eee; padding-top: 8px; }
    .badge { display: inline-block; background: #fef2f2; color: #DC2626; border: 1px solid #fecaca; padding: 2px 8px; font-size: 10px; font-weight: bold; margin-bottom: 8px; }
  </style>
</head>
<body>
  <div class="header">
    <span class="badge">COBRANCA PIX — NAO E BOLETO BANCARIO</span>
    <h1>${escHtml(pix.merchant_name)}</h1>
    ${addressLine}
    <p>${escHtml(pix.merchant_city)}</p>
    <p>${nocDoc}</p>
    <p>Provix NOC — Gateway Interno de Cobranca SaaS</p>
  </div>

  <div class="section">
    <h2>Dados do provedor</h2>
    <div class="grid">
      <div><div class="label">Razao social</div><div class="value">${escHtml(providerName)}</div></div>
      <div><div class="label">CNPJ</div><div class="value">${escHtml(providerCnpj) || '—'}</div></div>
      <div><div class="label">Slug</div><div class="value">${escHtml(providerSlug)}</div></div>
      <div><div class="label">Referencia</div><div class="value">${escHtml(formatReferenceMonth(invoice.reference_month))}</div></div>
    </div>
  </div>

  <div class="section">
    <h2>Fatura</h2>
    <div class="amount-box">
      <div class="label">Valor a pagar</div>
      <div class="amount">${escHtml(formatBrl(amount))}</div>
      <div style="margin-top:6px;font-size:11px;color:#666;">Vencimento: ${formatDateBr(invoice.due_date)}</div>
    </div>
  </div>

  <div class="section">
    <h2>Pagamento via PIX</h2>
    <div class="qr-wrap">
      <img src="${pix.qrcode_image}" alt="QR Code PIX" />
    </div>
    <p style="text-align:center;font-size:11px;color:#666;margin:8px 0;">Escaneie o QR Code com o app do seu banco</p>
    <div class="label" style="margin-bottom:4px;">PIX copia e cola</div>
    <div class="pix-code">${escHtml(pix.qrcode)}</div>
    <p style="font-size:10px;color:#666;margin-top:6px;">TX ID: ${escHtml(pix.tx_id)}</p>
  </div>

  <div class="instructions">
    <strong>Instrucoes de pagamento</strong><br/>
    1. Abra o aplicativo do seu banco e escolha pagar com PIX.<br/>
    2. Escaneie o QR Code acima ou cole o codigo PIX copia e cola.<br/>
    3. Confira o valor e o beneficiario antes de confirmar.<br/>
    4. Apos o pagamento, envie o comprovante ao NOC Provix para baixa manual da fatura.<br/>
    <em>Este documento nao possui linha digitavel nem registro bancario. E uma cobranca via PIX do Gateway Interno.</em>
  </div>

  <div class="footer">
    Documento gerado em ${new Date().toLocaleString('pt-BR')} — Provix ISP
  </div>
</body>
</html>`;
  }

  async generateBoletoPdf(
    invoiceId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    try {
      const charge = await this.internalBillingService.preparePixCharge(invoiceId);
      const html = this.buildHtml(
        charge.invoice,
        {
          qrcode: charge.qrcode,
          qrcode_image: charge.qrcode_image,
          tx_id: charge.tx_id,
          merchant_name: charge.merchant_name,
          merchant_city: charge.merchant_city,
          merchant_address: charge.merchant_address,
          pix_key: charge.pix_key,
          pix_key_type: charge.pix_key_type,
        },
        charge.amount,
      );

      const buffer = await this.pdfService.htmlToPdf(html);
      const slug = charge.invoice.provider?.slug || 'provedor';
      const filename = `fatura-${charge.invoice.reference_month}-${slug}.pdf`;

      return { buffer, filename };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Falha ao gerar PDF de cobranca SaaS (invoice=${invoiceId}): ${message}`,
      );
      throw new BadRequestException(
        `Falha ao gerar PDF de cobranca: ${message}`,
      );
    }
  }
}
