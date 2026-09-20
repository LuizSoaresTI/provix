import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import * as QRCode from 'qrcode';
import { PdfService } from '../../shared/pdf/pdf.service';
import { CarneService } from './carne.service';
import {
  buildInternalBoletoPageInner,
  escHtml,
  formatDateBr,
  formatMoneyBr,
  resolveImageSrc,
  InternalBoletoPdfData,
} from '../gateways/internal/internal-boleto-pdf-html.util';
import {
  preparePrintLogoDataUrl,
  preparePrintLogoPng,
} from '../gateways/internal/print-logo.util';
import { extractPixEmvFromPdf } from '../gateways/lytex/lytex-pix-from-pdf.util';

type CarnePrintData = Awaited<ReturnType<CarneService['getCarnePrintData']>>;
type CarneCover = CarnePrintData['cover'];
type CarneParcela = CarnePrintData['parcelas'][number] & {
  boleto_pdf?: string | null;
  boleto_link?: string | null;
  gateway?: string | null;
  pix_qrcode?: string | null;
  pix_qrcode_image?: string | null;
};
type CarneSlipLayout = 'efi-slip' | 'sicoob-slip' | 'asaas-slip' | 'internal-slip';
type CarnePartLayout = CarneSlipLayout | 'full-page';

@Injectable()
export class CarnePdfService {
  private readonly logger = new Logger(CarnePdfService.name);

  constructor(
    private readonly carneService: CarneService,
    private readonly pdfService: PdfService,
  ) {}

  private formatMonthYear(d?: string): string {
    if (!d) return '—';
    const date = new Date(`${String(d).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(date.getTime())) return String(d);
    return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  }

  private formatClientFullAddress(cover: CarneCover & { client_complement?: string }): string {
    const street = [cover.client_address, cover.client_number]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
    const cityUf = [cover.client_city, cover.client_state].filter(Boolean).join(' - ');
    return [street, cover.client_complement, cover.client_neighborhood, cityUf, cover.client_zip]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  private formatClientAddressLines(cover: CarneCover & { client_complement?: string }): string[] {
    const street = [cover.client_address, cover.client_number]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
    const cityUf = [cover.client_city, cover.client_state].filter(Boolean).join(' - ');
    const place = [cover.client_neighborhood, cityUf, cover.client_zip]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
    return [street, String(cover.client_complement || '').trim(), place].filter(Boolean);
  }

  private coverPeriod(cover: CarneCover): string {
    if (cover.last_due_date) {
      return `${this.formatMonthYear(cover.first_due_date)} a ${this.formatMonthYear(cover.last_due_date)}`;
    }
    return this.formatMonthYear(cover.first_due_date);
  }

  private providerLines(cover: CarneCover): string[] {
    const lines: string[] = [];
    if (cover.provider_cnpj) lines.push(`CNPJ: ${cover.provider_cnpj}`);
    if (cover.provider_phone) lines.push(`Tel: ${cover.provider_phone}`);
    if (cover.provider_email) lines.push(String(cover.provider_email));
    if (cover.provider_address) lines.push(String(cover.provider_address));
    if (cover.provider_website) lines.push(String(cover.provider_website));
    return lines;
  }

  private buildCoverInner(cover: CarneCover): string {
    const displayName = escHtml(cover.provider_trade_name || cover.provider_name || 'Provedor');
    const processedLogo = preparePrintLogoDataUrl(cover.provider_logo);
    const logoSrc = processedLogo || resolveImageSrc(cover.provider_logo);
    const logoImg = logoSrc
      ? `<img src="${logoSrc}" alt="Logo" style="height:92px;max-width:280px;width:auto;object-fit:contain" />`
      : '';
    const companyMeta = this.providerLines(cover)
      .map((line) => `<div>${escHtml(line)}</div>`)
      .join('');

    const clientRows = [
      ['Cliente', cover.client_name],
      ['CPF/CNPJ', cover.client_document],
      ['Endereco', this.formatClientFullAddress(cover)],
      ['Bairro', cover.client_neighborhood],
      [
        'Cidade/UF',
        cover.client_city ? `${cover.client_city} - ${cover.client_state || ''}` : '',
      ],
      ['CEP', cover.client_zip],
    ]
      .map(
        ([label, value]) =>
          `<div style="display:flex;gap:8px;border-bottom:0.5px solid #eee;padding:7px 0;font-size:13px">
            <span style="color:#555;width:110px">${escHtml(label)}:</span>
            <span style="font-weight:500">${escHtml(value || '—')}</span>
          </div>`,
      )
      .join('');

    const summary = [
      ['Plano', cover.plan_name],
      ['Valor mensal', formatMoneyBr(cover.monthly_amount)],
      ['Vencimento', `Todo dia ${cover.due_day}`],
      ['Total de parcelas', `${cover.months} parcelas`],
      ['Periodo', this.coverPeriod(cover)],
      ['Valor total', formatMoneyBr(cover.total_value)],
    ]
      .map(
        ([label, value]) =>
          `<div style="display:flex;justify-content:space-between;border-bottom:0.5px solid #e5e7eb;padding:7px 0;font-size:13px">
            <span style="color:#555">${escHtml(label)}</span><span style="font-weight:500">${escHtml(value)}</span>
          </div>`,
      )
      .join('');

    const propNote = cover.is_proportional
      ? '<div style="color:#ca8a04;margin-bottom:8px">* Primeira parcela proporcional ao periodo de ativacao</div>'
      : '';

    return `
      <div style="font-family:Arial,sans-serif;padding:8px 4px;color:#111">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:24px;margin-bottom:20px">
          <div>${logoImg}</div>
          <div style="text-align:right">
            <div style="font-size:18px;font-weight:bold;color:#DC2626">${displayName}</div>
            <div style="font-size:12px;color:#555;line-height:1.45;margin-top:4px">${companyMeta}</div>
          </div>
        </div>
        <div style="font-size:16px;font-weight:bold;text-align:center;border-top:2px solid #DC2626;border-bottom:2px solid #DC2626;padding:12px 0;margin-bottom:24px;letter-spacing:2px">
          CARNE DE PAGAMENTO
        </div>
        <div style="font-size:12px;font-weight:bold;color:#555;margin-bottom:8px;letter-spacing:0.5px">DADOS DO CLIENTE</div>
        <div style="margin-bottom:24px">${clientRows}</div>
        <div style="font-size:12px;font-weight:bold;color:#555;margin-bottom:8px;letter-spacing:0.5px">RESUMO DO CARNE</div>
        <div style="background:#f8f9fa;border-radius:8px;padding:16px;margin-bottom:24px">${summary}</div>
        <div style="font-size:12px;color:#555;text-align:center">
          ${propNote}
          Emitido em: ${new Date().toLocaleDateString('pt-BR')}
        </div>
      </div>`;
  }

  private buildCarneCoverDocument(
    data: CarnePrintData,
    compact = false,
    compactSize = '210mm 88mm',
  ): string {
    const cover = data.cover;
    const parcelas = data.parcelas as CarneParcela[];
    const qtde = parcelas.length;
    const unit = Number(parcelas[0]?.amount ?? cover.monthly_amount);
    const displayName = escHtml(cover.provider_trade_name || cover.provider_name || 'Provedor');
    const processedLogo = preparePrintLogoDataUrl(cover.provider_logo);
    const logoSrc = processedLogo || resolveImageSrc(cover.provider_logo);
    const logoImg = logoSrc
      ? `<img src="${logoSrc}" alt="Logo" style="height:${compact ? '52px' : '72px'};max-width:240px;width:auto;object-fit:contain" />`
      : '';
    const companyBits = [
      cover.provider_email,
      cover.provider_cnpj ? `CNPJ: ${cover.provider_cnpj}` : '',
      cover.provider_phone ? `Telefone: ${cover.provider_phone}` : '',
    ]
      .filter(Boolean)
      .map((line) => `<div>${escHtml(String(line))}</div>`)
      .join('');
    const firstDue = formatDateBr(parcelas[0]?.due_date || cover.first_due_date);
    const fullAddress = this.formatClientFullAddress(cover);

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: ${compact ? compactSize : 'A4 portrait'}; margin: ${compact ? '0' : '10mm'}; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; }
  </style>
</head>
<body>
  <div style="padding:${compact ? '2px 2px 0' : '4px 2px'}">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:${compact ? '6px' : '18px'}">
      <div>${logoImg}</div>
      <div style="text-align:center;flex:1">
        <div style="font-size:16px;font-weight:bold;letter-spacing:0.4px">${displayName}</div>
        <div style="font-size:11px;color:#333;line-height:1.45;margin-top:4px">${companyBits}</div>
      </div>
      <div style="width:80px"></div>
    </div>

    <div style="display:flex;justify-content:space-between;gap:16px;align-items:flex-start;margin-bottom:${compact ? '8px' : '14px'}">
      <div>
        <div style="font-size:11px;font-weight:bold;margin-bottom:6px">DADOS DO CLIENTE</div>
        <div style="font-size:13px;font-weight:bold">${escHtml(cover.client_name || '')}</div>
        <div style="font-size:12px;margin-top:4px">CPF: ${escHtml(cover.client_document || '—')}</div>
        ${
          fullAddress
            ? `<div style="font-size:11px;margin-top:6px;line-height:1.35;max-width:360px">${escHtml(fullAddress)}</div>`
            : ''
        }
      </div>
      <div style="display:flex;gap:8px">
        <div style="border:1px solid #cfcfcf;border-radius:6px;padding:8px 12px;min-width:110px">
          <div style="font-size:10px;font-weight:bold">TITULOS</div>
          <div style="font-size:16px;font-weight:bold;margin-top:4px">${qtde}</div>
        </div>
        <div style="border:1px solid #cfcfcf;border-radius:6px;padding:8px 12px;min-width:130px">
          <div style="font-size:10px;font-weight:bold">VENCIMENTO</div>
          <div style="font-size:16px;font-weight:bold;margin-top:4px">${escHtml(firstDue)}</div>
        </div>
        <div style="border:1px solid #cfcfcf;border-radius:6px;padding:8px 12px;min-width:120px">
          <div style="font-size:10px;font-weight:bold">VALOR</div>
          <div style="font-size:16px;font-weight:bold;margin-top:4px">${escHtml(formatMoneyBr(unit))}</div>
        </div>
      </div>
    </div>

    <div style="background:#ededed;padding:7px 10px;font-size:11px;font-weight:bold">
      OBSERVACAO
      <span style="font-weight:normal;margin-left:8px">Carne de pagamento - ${qtde} titulos</span>
    </div>
    <div style="padding:7px 10px 2px;font-size:11px;line-height:1.4">
      <span style="font-weight:bold">PLANO</span>
      <span style="font-weight:normal;margin-left:8px">${escHtml(cover.plan_name || '—')}</span>
    </div>
  </div>
</body>
</html>`;
  }

  private buildCoverDocument(cover: CarneCover): string {
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; color: #111; }
  </style>
</head>
<body>
  ${this.buildCoverInner(cover)}
</body>
</html>`;
  }

  private buildInternalSlipDeckHtml(data: CarnePrintData, parcelas: CarneParcela[]): string {
    const cover = data.cover;
    const clientAddress = this.formatClientFullAddress(cover) || undefined;

    const boletoSections = parcelas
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
    @page { size: 20cm 8cm; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; color: #000; }
    .boleto-section {
      page-break-after: always;
      font-size: 9px;
      line-height: 1.35;
    }
    .boleto-section:last-child { page-break-after: auto; }
  </style>
</head>
<body>
  ${boletoSections}
</body>
</html>`;
  }

  private officialPdfSource(parcela: CarneParcela): string {
    const pdf = String(parcela.boleto_pdf || '').trim();
    if (pdf) return pdf;
    const link = String(parcela.boleto_link || '').trim();
    if (!link) return '';
    try {
      const host = new URL(link).hostname.toLowerCase();
      if (host === 'lytex.com.br' || host.endsWith('.lytex.com.br')) {
        return '';
      }
    } catch {
      /* nao e URL absoluta */
    }
    return link;
  }

  private isOfficialPdfSource(source: string): boolean {
    const src = String(source || '').trim();
    return (
      src.startsWith('http://') ||
      src.startsWith('https://') ||
      src.startsWith('data:application/pdf') ||
      src.length > 400
    );
  }

  private isEfiSource(source: string, gateway?: string | null): boolean {
    const g = String(gateway || '').toLowerCase();
    const s = String(source || '').toLowerCase();
    return g === 'efi' || s.includes('sejaefi') || s.includes('gerencianet');
  }

  private isAsaasSource(source: string, gateway?: string | null): boolean {
    const g = String(gateway || '').toLowerCase();
    const s = String(source || '').toLowerCase();
    return g === 'asaas' || s.includes('asaas.com');
  }

  private partLayout(source: string, gateway?: string | null): CarnePartLayout {
    const g = String(gateway || '').toLowerCase();
    if (g === 'sicoob') return 'sicoob-slip';
    if (this.isEfiSource(source, gateway)) return 'efi-slip';
    if (g === 'lytex' || this.isAsaasSource(source, gateway)) return 'asaas-slip';
    return 'internal-slip';
  }

  private slipClipBox(width: number, height: number, layout: CarneSlipLayout) {
    if (height < 700) {
      return { left: 0, bottom: 0, right: width, top: height };
    }
    if (layout === 'efi-slip') {
      return {
        left: 0,
        bottom: Math.min(178, height * 0.22),
        right: width,
        top: Math.min(484, height * 0.58),
      };
    }
    if (layout === 'sicoob-slip') {
      // O PDF oficial (594x839) tem ~29pt de branco nas laterais e ~16pt abaixo
      // do codigo de barras. Recortar isso permite ampliar a ficha ate a largura da A4
      // sem distorcer QR/codigo de barras. Tres fichas (~13,4 cm cada) nao cabem.
      const padX = Math.min(28, width * 0.048);
      const padBottom = Math.min(16, height * 0.02);
      return {
        left: padX,
        bottom: padBottom,
        right: width - padX,
        top: Math.min(395, height * 0.47),
      };
    }
    if (layout === 'asaas-slip') {
      const padX = Math.min(18, width * 0.03);
      const padBottom = Math.min(14, height * 0.018);
      return {
        left: padX,
        bottom: padBottom,
        right: width - padX,
        top: Math.min(410, height * 0.49),
      };
    }
    return {
      left: 0,
      bottom: 0,
      right: width,
      top: Math.min(height * 0.48, 404),
    };
  }

  /**
   * Gera um QR PIX limpo (EMV) e desenha na ficha. Nao copia o recorte do PDF
   * oficial — o recorte sai distorcido e o app da Caixa nao le.
   */
  private async stampLytexPixQrOnFicha(
    pdfBuffer: Buffer,
    parcela: CarneParcela,
  ): Promise<Buffer> {
    let emv = String(parcela.pix_qrcode || '').trim();
    if (!emv.startsWith('000201')) {
      emv = (await extractPixEmvFromPdf(pdfBuffer)) || '';
      if (emv) parcela.pix_qrcode = emv;
    }
    if (!emv.startsWith('000201')) {
      this.logger.warn(`Lytex QR sem EMV fatura=#${parcela.invoice_id}`);
      return pdfBuffer;
    }

    let png: Buffer;
    try {
      png = await QRCode.toBuffer(emv, {
        type: 'png',
        errorCorrectionLevel: 'M',
        margin: 4,
        width: 384,
        color: { dark: '#000000', light: '#FFFFFF' },
      });
    } catch (err: any) {
      this.logger.warn(
        `Lytex QR gerado falhou fatura=#${parcela.invoice_id}: ${err?.message || err}`,
      );
      return pdfBuffer;
    }

    const { PDFDocument, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const img = await doc.embedPng(png);

    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      const padX = Math.min(18, width * 0.03);
      const padBottom = Math.min(14, height * 0.018);
      const clipTop = height < 700 ? height : Math.min(410, height * 0.49);
      const clipW = width - padX * 2;
      const clipH = Math.max(80, clipTop - padBottom);
      const size = Math.min(clipH * 0.22, clipW * 0.155);
      const x = padX + clipW * 0.40;
      const y = padBottom + clipH * 0.40;

      page.drawRectangle({
        x: x - 4,
        y: y - 4,
        width: size + 8,
        height: size + 8,
        color: rgb(1, 1, 1),
      });
      page.drawImage(img, { x, y, width: size, height: size });
    }

    return Buffer.from(await doc.save());
  }

  private async loadBoletoPdfBuffer(source: string, label: string): Promise<Buffer> {
    const raw = String(source || '').trim();
    if (!raw) {
      throw new Error(`${label}: fonte de PDF vazia`);
    }

    if (raw.startsWith('data:')) {
      const comma = raw.indexOf(',');
      const b64 = comma >= 0 ? raw.slice(comma + 1) : raw;
      const buf = Buffer.from(b64, 'base64');
      this.assertPdfMagic(buf, label);
      return buf;
    }

    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      const res = await axios.get<ArrayBuffer>(raw, {
        responseType: 'arraybuffer',
        timeout: 30000,
        maxRedirects: 5,
        validateStatus: (status) => status >= 200 && status < 400,
      });
      const buf = Buffer.from(res.data);
      this.assertPdfMagic(buf, label);
      return buf;
    }

    const buf = Buffer.from(raw, 'base64');
    this.assertPdfMagic(buf, label);
    return buf;
  }

  private assertPdfMagic(buf: Buffer, label: string) {
    if (buf.length < 5 || buf.subarray(0, 4).toString('utf8') !== '%PDF') {
      throw new Error(`${label}: o arquivo obtido nao e um PDF valido`);
    }
  }

  private formatPagadorNameLine(cover: CarneCover): string {
    const name = String(cover.client_name || '').trim().toLocaleUpperCase('pt-BR');
    const cpf = String(cover.client_document || '').replace(/\D/g, '');
    if (!name) return cpf ? `CPF: ${cpf}` : '';
    return cpf ? `${name} CPF: ${cpf}` : name;
  }

  private wrapPdfText(
    text: string,
    font: { widthOfTextAtSize: (value: string, size: number) => number },
    size: number,
    maxWidth: number,
  ): string[] {
    const splitWord = (word: string): string[] => {
      if (font.widthOfTextAtSize(word, size) <= maxWidth) return [word];
      const parts: string[] = [];
      let chunk = '';
      for (const ch of word) {
        const next = chunk + ch;
        if (chunk && font.widthOfTextAtSize(next, size) > maxWidth) {
          parts.push(chunk);
          chunk = ch;
        } else {
          chunk = next;
        }
      }
      if (chunk) parts.push(chunk);
      return parts.length ? parts : [word];
    };

    const words = String(text || '')
      .split(/\s+/)
      .filter(Boolean)
      .flatMap(splitWord);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (!current || font.widthOfTextAtSize(next, size) <= maxWidth) {
        current = next;
        continue;
      }
      if (current) lines.push(current);
      current = word;
    }
    if (current) lines.push(current);
    return lines.length ? lines : [text];
  }

  private async stampSicoobPagadorAddress(
    pdfBuffer: Buffer,
    cover: CarneCover & { client_complement?: string },
  ): Promise<Buffer> {
    const nameLine = this.formatPagadorNameLine(cover);
    const addressLines = this.formatClientAddressLines(cover).map((line) =>
      line.toLocaleUpperCase('pt-BR'),
    );
    const sourceLines = [nameLine, ...addressLines].filter(Boolean);
    if (!sourceLines.length) return pdfBuffer;

    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const size = 6.2;
    const lineHeight = 8;

    for (const page of doc.getPages()) {
      const { height } = page.getSize();
      if (height < 700) continue;

      const stamp = (
        yFromTop: number,
        x: number,
        coverW: number,
        textW: number,
        coverH: number,
        borderX: number,
      ) => {
        const lines = sourceLines
          .flatMap((line) => this.wrapPdfText(line, font, size, textW))
          .slice(0, 5);
        const y = height - yFromTop - coverH;
        page.drawRectangle({
          x,
          y,
          width: coverW,
          height: coverH,
          color: rgb(1, 1, 1),
        });
        page.drawLine({
          start: { x: borderX, y },
          end: { x: borderX, y: y + coverH },
          thickness: 0.7,
          color: rgb(0, 0, 0),
        });
        lines.forEach((text, idx) => {
          page.drawText(text, {
            x: x + 3,
            y: y + coverH - 10 - idx * lineHeight,
            size,
            font,
            color: rgb(0, 0, 0),
          });
        });
      };

      // Recibo (topo): nao encostar no "Numero do Documento" (~x=405).
      stamp((248 / 839) * height, 34, 369, 230, 72, 404.9);
      // Ficha (o que o carne mostra): cobre CPF/CEP originais a direita e
      // redesenha a linha do Pagador (~x=418.8) para nao "comer" a coluna.
      stamp((707 / 839) * height, 32, 386, 230, 53, 418.8);
    }

    return Buffer.from(await doc.save());
  }

  private paintSicoobPagadorOnSlip(
    page: any,
    font: { widthOfTextAtSize: (value: string, size: number) => number },
    rgb: (r: number, g: number, b: number) => unknown,
    drawX: number,
    drawY: number,
    drawW: number,
    drawH: number,
    cover: CarneCover & { client_complement?: string },
  ) {
    const clipLeft = 28;
    const clipBottom = 16;
    const clipTop = 395;
    const origWidth = 594;
    const origHeight = 839;
    const scaleX = drawW / (origWidth - clipLeft * 2);
    const scaleY = drawH / (clipTop - clipBottom);
    const maskX = 32;
    const maskYFromTop = 707;
    const maskW = 386;
    const maskH = 53;
    const borderXOrig = 418.8;
    const maskYOrig = origHeight - maskYFromTop - maskH;
    const x = drawX + (maskX - clipLeft) * scaleX;
    const y = drawY + (maskYOrig - clipBottom) * scaleY;
    const width = maskW * scaleX;
    const height = maskH * scaleY;
    const borderX = drawX + (borderXOrig - clipLeft) * scaleX;
    const size = 6.2;
    const lineHeight = 7;
    const textW = Math.max(120, width - 16);
    const nameLine = this.formatPagadorNameLine(cover);
    const addressLines = this.formatClientAddressLines(cover).map((line) =>
      line.toLocaleUpperCase('pt-BR'),
    );
    const lines = [nameLine, ...addressLines]
      .filter(Boolean)
      .flatMap((line) => this.wrapPdfText(line, font, size, textW))
      .slice(0, 5);
    const black = rgb(0, 0, 0);
    const white = rgb(1, 1, 1);
    page.drawRectangle({ x, y, width, height, color: white });
    page.drawLine({
      start: { x: borderX, y },
      end: { x: borderX, y: y + height },
      thickness: 0.7,
      color: black,
    });
    lines.forEach((text, idx) => {
      page.drawText(text, {
        x: x + 3,
        y: y + height - 9 - idx * lineHeight,
        size,
        font,
        color: black,
      });
    });
  }

  private balancedChunkSizes(total: number, maxPerPage: number): number[] {
    if (total <= 0) return [];
    if (total <= maxPerPage) return [total];
    const pages = Math.ceil(total / maxPerPage);
    const base = Math.floor(total / pages);
    const remainder = total % pages;
    return Array.from({ length: pages }, (_, i) => (i < remainder ? base + 1 : base));
  }

  private async composeCarnePages(
    parts: { buffer: Buffer; layout: CarnePartLayout }[],
    coverPdf?: Buffer,
    pagadorCover?: CarneCover,
  ): Promise<Buffer> {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const out = await PDFDocument.create();
    const a4Width = 595.28;
    const a4Height = 841.89;
    const pagadorFont = pagadorCover
      ? await out.embedFont(StandardFonts.HelveticaBold)
      : null;

    type EmbeddedSlip = Awaited<ReturnType<typeof out.embedPages>>[number];
    const pendingSlips: { slip: EmbeddedSlip; layout: CarneSlipLayout }[] = [];
    let pendingLayout: CarneSlipLayout | null = null;

    const slipsPerPage = (_layout: CarneSlipLayout) => 3;

    const drawInSlot = (
      page: ReturnType<typeof out.addPage>,
      embedded: EmbeddedSlip,
      slotIndex: number,
      perPage: number,
      gap: number,
      align: 'center' | 'top' | 'bottom' = 'center',
    ) => {
      const slotHeight = (a4Height - gap * (perPage - 1)) / perPage;
      const marginX = 6;
      const maxW = a4Width - marginX * 2;
      const scale = Math.min(maxW / embedded.width, slotHeight / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      const slotBottom = a4Height - slotIndex * (slotHeight + gap) - slotHeight;
      let y = slotBottom + (slotHeight - drawH) / 2;
      if (align === 'top') y = slotBottom + slotHeight - drawH;
      if (align === 'bottom') y = slotBottom;
      page.drawPage(embedded, {
        x: marginX + (maxW - drawW) / 2,
        y,
        width: drawW,
        height: drawH,
      });
    };

    const drawSicoobColumn = (
      page: ReturnType<typeof out.addPage>,
      items: EmbeddedSlip[],
      coverCount = 0,
    ) => {
      const perPage = 3;
      const gap = 2;
      const marginX = 20;
      const marginY = 16;
      const maxW = a4Width - marginX * 2;
      const slotHeight = (a4Height - marginY * 2 - gap * (perPage - 1)) / perPage;
      const refSlipW = Math.min(555, maxW);
      const refSlipH = Math.min(267, slotHeight);
      const packFromTop = coverCount > 0;
      const slipsAfter = Math.max(0, items.length - coverCount);
      const reservedSlips = slipsAfter * refSlipH + Math.max(0, slipsAfter) * gap;
      const maxCoverH = a4Height - marginY * 2 - reservedSlips;
      let cursorTop = a4Height - marginY;
      for (let idx = 0; idx < items.length; idx += 1) {
        const el = items[idx];
        const isCover = idx < coverCount;
        let drawW: number;
        let drawH: number;
        if (isCover && packFromTop) {
          const scale = Math.min(maxW / el.width, 1);
          drawW = el.width * scale;
          drawH = el.height * scale;
          if (drawH > maxCoverH && maxCoverH > 80) {
            const fit = maxCoverH / drawH;
            drawW *= fit;
            drawH = maxCoverH;
          }
        } else if (isCover) {
          const slotScale = Math.min(maxW / el.width, slotHeight / el.height, 1);
          drawW = el.width * slotScale;
          drawH = el.height * slotScale;
        } else {
          drawW = refSlipW;
          drawH = refSlipH;
        }
        const slotTop = packFromTop
          ? cursorTop
          : a4Height - marginY - idx * (slotHeight + gap);
        const drawX = (a4Width - drawW) / 2;
        const drawY = slotTop - drawH;
        page.drawPage(el, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });
        if (!isCover && pagadorCover && pagadorFont) {
          this.paintSicoobPagadorOnSlip(
            page,
            pagadorFont,
            rgb,
            drawX,
            drawY,
            drawW,
            drawH,
            pagadorCover,
          );
        }
        if (packFromTop) {
          cursorTop = drawY - gap;
        }
      }
    };

    const flushSlips = () => {
      if (!pendingSlips.length || !pendingLayout) return;
      const perPage = slipsPerPage(pendingLayout);
      const fillWidth = pendingLayout === 'sicoob-slip';
      const sizes = this.balancedChunkSizes(pendingSlips.length, perPage);
      let offset = 0;
      for (const size of sizes) {
        const group = pendingSlips.slice(offset, offset + size);
        offset += size;
        const page = out.addPage([a4Width, a4Height]);
        if (fillWidth) {
          drawSicoobColumn(page, group.map((item) => item.slip));
        } else {
          for (let g = 0; g < group.length; g += 1) {
            drawInSlot(page, group[g].slip, g, perPage, 8, 'top');
          }
        }
      }
      pendingSlips.length = 0;
      pendingLayout = null;
    };

    const pairCoverWithFirstSlip = async (coverBuffer: Buffer) => {
      if (!pendingSlips.length) return false;
      const layout = pendingSlips[0].layout;
      const perPage = slipsPerPage(layout);
      const fillWidth = layout === 'sicoob-slip';
      const coverDoc = await PDFDocument.load(coverBuffer, { ignoreEncryption: true });
      const coverPage = coverDoc.getPages()[0];
      const { width: coverW, height: coverH } = coverPage.getSize();
      const trimBottom = Math.min(8, coverH * 0.04);
      const [coverEmbedded] = await out.embedPages(
        [coverPage],
        [{ left: 0, bottom: trimBottom, right: coverW, top: coverH }],
      );
      const page = out.addPage([a4Width, a4Height]);
      const first = pendingSlips.shift()!;
      if (fillWidth) {
        const packed = [coverEmbedded, first.slip];
        if (pendingSlips.length) packed.push(pendingSlips.shift()!.slip);
        drawSicoobColumn(page, packed, 1);
      } else {
        drawInSlot(page, coverEmbedded, 0, perPage, 8, 'bottom');
        drawInSlot(page, first.slip, 1, perPage, 8, 'top');
        if (perPage === 3 && pendingSlips.length) {
          const second = pendingSlips.shift()!;
          drawInSlot(page, second.slip, 2, perPage, 8, 'top');
        }
      }
      pendingLayout = pendingSlips[0]?.layout ?? layout;
      return true;
    };

    for (const part of parts) {
      const src = await PDFDocument.load(part.buffer, { ignoreEncryption: true });
      if (part.layout === 'full-page') {
        flushSlips();
        const copied = await out.copyPages(src, src.getPageIndices());
        copied.forEach((page) => out.addPage(page));
        continue;
      }
      const slipLayout = part.layout;
      if (pendingLayout && pendingLayout !== slipLayout) {
        flushSlips();
      }
      pendingLayout = slipLayout;
      const pages = src.getPages();
      const boxes = pages.map((page) => {
        const { width, height } = page.getSize();
        return this.slipClipBox(width, height, slipLayout);
      });
      const embedded = await out.embedPages(pages, boxes);
      pendingSlips.push(...embedded.map((slip) => ({ slip, layout: slipLayout })));
    }

    if (coverPdf && pendingSlips.length) {
      await pairCoverWithFirstSlip(coverPdf);
    } else if (coverPdf) {
      const coverDoc = await PDFDocument.load(coverPdf, { ignoreEncryption: true });
      const [copied] = await out.copyPages(coverDoc, [0]);
      out.addPage(copied);
    }
    flushSlips();

    return Buffer.from(await out.save());
  }

  private async stampSystemLogoOnBoletoPages(
    pdfBuffer: Buffer,
    logoSrc?: string,
    skipFirstPages = 1,
    lastPageExclusive?: number,
  ): Promise<Buffer> {
    const logoPng = preparePrintLogoPng(logoSrc);
    if (!logoPng) return pdfBuffer;

    const { PDFDocument, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const image = await doc.embedPng(logoPng);
    const pages = doc.getPages();
    const end = lastPageExclusive ?? pages.length;

    for (let i = skipFirstPages; i < end && i < pages.length; i += 1) {
      const page = pages[i];
      const { height } = page.getSize();
      const box = { x: 18, y: height - 96, width: 138, height: 52 };
      page.drawRectangle({
        x: 12,
        y: height - 128,
        width: 150,
        height: 96,
        color: rgb(1, 1, 1),
      });
      const scale = Math.min(box.width / image.width, box.height / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      page.drawImage(image, {
        x: box.x,
        y: box.y + (box.height - h) / 2,
        width: w,
        height: h,
      });
    }

    return Buffer.from(await doc.save());
  }

  private safeFilename(name: string, fallback: string): string {
    const cleaned = String(name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
    return cleaned || fallback;
  }

  private async renderPrintPdf(data: CarnePrintData): Promise<Buffer> {
    const parcelas = data.parcelas as CarneParcela[];
    const includeCover = data.include_cover !== false;

    if (
      !includeCover &&
      parcelas.length === 1 &&
      this.isOfficialPdfSource(this.officialPdfSource(parcelas[0]))
    ) {
      const source = this.officialPdfSource(parcelas[0]);
      const label = `Fatura #${parcelas[0].invoice_id}`;
      try {
        let buffer = await this.loadBoletoPdfBuffer(source, label);
        if (this.partLayout(source, parcelas[0].gateway) === 'sicoob-slip') {
            buffer = await this.stampSicoobPagadorAddress(buffer, data.cover);
        }
        return this.stampSystemLogoOnBoletoPages(
          buffer,
          data.cover.provider_logo,
          0,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new BadRequestException(
          `Falha ao obter o boleto oficial da ${label}: ${message}`,
        );
      }
    }

    const parts: { buffer: Buffer; layout: CarnePartLayout }[] = [];
    const pendingInternal: CarneParcela[] = [];

    const flushInternal = async () => {
      if (!pendingInternal.length) return;
      parts.push({
        buffer: await this.pdfService.htmlToPdfSized(
          this.buildInternalSlipDeckHtml(data, pendingInternal.splice(0)),
          {
            preferCSSPageSize: true,
            margin: { top: '0', bottom: '0', left: '0', right: '0' },
          },
        ),
        layout: 'internal-slip',
      });
    };

    for (const parcela of parcelas) {
      const source = this.officialPdfSource(parcela);
      if (this.isOfficialPdfSource(source)) {
        await flushInternal();
        const label = `Parcela ${parcela.numero} (fatura #${parcela.invoice_id})`;
        try {
          let buffer = await this.loadBoletoPdfBuffer(source, label);
          const layout = this.partLayout(source, parcela.gateway);
          if (layout === 'sicoob-slip') {
            buffer = await this.stampSicoobPagadorAddress(buffer, data.cover);
          }
          if (String(parcela.gateway || '').toLowerCase() === 'lytex') {
            buffer = await this.stampLytexPixQrOnFicha(buffer, parcela);
          }
          parts.push({
            buffer,
            layout,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw new BadRequestException(
            `Falha ao obter o boleto oficial da ${label}: ${message}`,
          );
        }
      } else {
        pendingInternal.push(parcela);
      }
    }
    await flushInternal();

    if (!parts.length) {
      throw new BadRequestException('Nenhuma cobranca encontrada para impressao');
    }

    let coverPdf: Buffer | undefined;
    if (includeCover) {
      const pairCover = parts.some((part) => part.layout !== 'full-page');
      const sicoobPair = parts.some((part) => part.layout === 'sicoob-slip');
      const compactSize = sicoobPair ? '210mm 62mm' : '210mm 88mm';
      coverPdf = await this.pdfService.htmlToPdfSized(
        this.buildCarneCoverDocument(data, pairCover, compactSize),
        {
          ...(pairCover
            ? {
                width: '210mm',
                height: sicoobPair ? '62mm' : '88mm',
              }
            : { format: 'A4', preferCSSPageSize: true }),
          margin: pairCover
            ? { top: '2mm', bottom: '0', left: '4mm', right: '4mm' }
            : { top: '4mm', bottom: '4mm', left: '5mm', right: '5mm' },
        },
      );
    }

    return this.composeCarnePages(parts, coverPdf, data.cover);
  }

  async generatePdf(
    slug: string,
    contractId: number,
    part: 'cover' | 'carne' = 'carne',
  ): Promise<{ buffer: Buffer; filename: string }> {
    try {
      const data = await this.carneService.getCarnePrintData(slug, contractId);
      if (part === 'cover') {
        const buffer = await this.pdfService.htmlToPdfSized(
          this.buildCarneCoverDocument(data, false),
          {
            format: 'A4',
            preferCSSPageSize: true,
            margin: { top: '10mm', bottom: '10mm', left: '12mm', right: '12mm' },
          },
        );
        return { buffer, filename: `capa-carne-contrato-${contractId}.pdf` };
      }
      const buffer = await this.renderPrintPdf({ ...data, include_cover: false });
      return { buffer, filename: `carne-contrato-${contractId}.pdf` };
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

  async generatePdfForInvoices(
    slug: string,
    clientId: number,
    invoiceIds: number[],
  ): Promise<{ buffer: Buffer; filename: string }> {
    try {
      const data = await this.carneService.getInvoicesPrintData(slug, clientId, invoiceIds);
      const buffer = await this.renderPrintPdf({ ...data, include_cover: false });
      const clientPart = this.safeFilename(data.cover.client_name, `cliente-${clientId}`);
      const filename = `Cobranca_${clientPart}.pdf`;
      return { buffer, filename };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Falha ao gerar PDF dos titulos (client=${clientId}): ${message}`,
      );
      throw new BadRequestException(`Falha ao gerar PDF dos titulos: ${message}`);
    }
  }
}
