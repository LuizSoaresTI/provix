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
import { BoletoPdfResolver } from '../../common/storage/boleto-pdf-resolver';
import { BoletoStorageWriter } from '../../common/storage/boleto-storage-writer';

type CarnePrintData = Awaited<ReturnType<CarneService['getCarnePrintData']>>;
type CarneCover = CarnePrintData['cover'];
type CarneParcela = CarnePrintData['parcelas'][number] & {
  boleto_pdf?: string | null;
  boleto_link?: string | null;
  boleto_barcode?: string | null;
  gateway?: string | null;
  pix_qrcode?: string | null;
  pix_qrcode_image?: string | null;
};
type CarneSlipLayout = 'efi-slip' | 'sicoob-slip' | 'asaas-slip' | 'internal-slip';
type CarnePartLayout = CarneSlipLayout | 'full-page';
type SicoobBox = { x: number; y: number; w: number; h: number };
type SicoobGeom = {
  frame: { left: number; bottom: number; right: number; top: number };
  qr?: SicoobBox;
  pagador: { x: number; y: number; w: number; h: number; borderX: number };
};

@Injectable()
export class CarnePdfService {
  private readonly logger = new Logger(CarnePdfService.name);

  constructor(
    private readonly carneService: CarneService,
    private readonly pdfService: PdfService,
    private readonly boletoPdfResolver: BoletoPdfResolver,
    private readonly boletoStorageWriter: BoletoStorageWriter,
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

  private resolveCoverAmounts(
    cover: CarneCover,
    parcelas: CarneParcela[],
  ): { valorPlano: number; proporcional: number | null } {
    const planAmount = Number(cover.monthly_amount);
    const slipAmounts = parcelas
      .map((parcela) => Number(parcela.amount))
      .filter((amount) => Number.isFinite(amount) && amount > 0);
    const valorPlano =
      Number.isFinite(planAmount) && planAmount > 0
        ? planAmount
        : slipAmounts.length
          ? Math.max(...slipAmounts)
          : 0;
    const marked = parcelas.find((parcela) => {
      const amount = Number(parcela.amount);
      return Boolean(parcela.is_proportional) && Number.isFinite(amount) && amount > 0;
    });
    const lower = parcelas.find((parcela) => {
      const amount = Number(parcela.amount);
      return Number.isFinite(amount) && amount > 0 && valorPlano > amount + 0.009;
    });
    const chosen = Number(marked?.amount ?? lower?.amount);
    const proporcional =
      Number.isFinite(chosen) && chosen > 0 && valorPlano > chosen + 0.009 ? chosen : null;
    return { valorPlano, proporcional };
  }

  private buildCarneCoverDocument(
    data: CarnePrintData,
    compact = false,
    compactSize = '210mm 88mm',
  ): string {
    const cover = data.cover;
    const parcelas = data.parcelas as CarneParcela[];
    const qtde = parcelas.length;
    const { valorPlano, proporcional } = this.resolveCoverAmounts(cover, parcelas);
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
          <div style="font-size:16px;font-weight:bold;margin-top:4px">${escHtml(formatMoneyBr(valorPlano))}</div>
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
      ${
        proporcional != null
          ? `<span style="font-weight:bold;margin-left:16px">BOLETO PROPORCIONAL</span><span style="font-weight:normal;margin-left:8px">${escHtml(formatMoneyBr(proporcional))}</span>`
          : ''
      }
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

  private async officialPdfSource(slug: string, parcela: CarneParcela): Promise<string> {
    const atual = String(parcela.boleto_pdf || '').trim();
    const resolvido = parcela.invoice_id
      ? await this.boletoPdfResolver.origem(slug, parcela.invoice_id, atual)
      : atual;
    const pdf = String(resolvido || '').trim();
    const link = String(parcela.boleto_link || '').trim();
    const preferred = this.preferEfiPdfUrl(pdf) || this.preferEfiPdfUrl(link);
    if (preferred) return preferred;
    if (pdf) return pdf;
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

  /** A pagina de visualizacao da Efi costuma cair no Cloudflare; o .pdf direto nao. */
  private preferEfiPdfUrl(source: string): string {
    const urls = this.efiPdfCandidateUrls(source);
    return urls.find((url) => /\.pdf($|\?)/i.test(url)) || '';
  }

  private efiPdfCandidateUrls(source: string): string[] {
    const raw = String(source || '').trim();
    if (!raw || (!raw.startsWith('http://') && !raw.startsWith('https://'))) {
      return [];
    }
    const urls: string[] = [];
    const push = (value: string) => {
      if (value && !urls.includes(value)) urls.push(value);
    };
    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase();
      const path = parsed.pathname.replace(/\/+$/, '');
      if (host === 'download.sejaefi.com.br' || host === 'download.gerencianet.com.br') {
        const withoutV1 = path.replace(/^\/v1(?=\/)/, '');
        const withPdf = withoutV1.toLowerCase().endsWith('.pdf')
          ? withoutV1
          : `${withoutV1}.pdf`;
        push(`https://download.sejaefi.com.br${withPdf}`);
      }
      if (
        host === 'visualizacao.gerencianet.com.br' ||
        host === 'visualizacao.sejaefi.com.br'
      ) {
        const parts = path.split('/').filter(Boolean);
        const emissao = parts.indexOf('emissao');
        if (emissao >= 0 && parts[emissao + 1] && parts[emissao + 2]) {
          const carnet = parts[emissao + 1];
          const middle = parts[emissao + 2].replace(/^A4CL-/i, '');
          const charge = parts[emissao + 3];
          push(
            charge
              ? `https://download.sejaefi.com.br/${carnet}/${middle}/${charge}.pdf`
              : `https://download.sejaefi.com.br/${carnet}/${middle}.pdf`,
          );
        }
      }
    } catch {
      /* URL invalida — usa a original */
    }
    push(raw);
    return urls;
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
    if (g === 'sicredi') return 'asaas-slip';
    if (this.isEfiSource(source, gateway)) return 'efi-slip';
    if (g === 'lytex' || this.isAsaasSource(source, gateway)) return 'asaas-slip';
    return 'internal-slip';
  }

  /**
   * Modelo oficial atual do Sicoob: logo da ficha em y~401, codigo de barras em y~74,
   * linha tracejada do recibo em y~440. O texto do cheque fica acima disso.
   */
  private sicoobFichaFrame(width = 595, height = 842) {
    const left = 16;
    const bottom = 62;
    const top = Math.min(height - 4, 446);
    const right = Math.max(left + 200, Math.min(width - 10, 580));
    return { left, bottom, right, top };
  }

  private sicoobPagadorMask() {
    return { x: 32, y: 126, w: 378, h: 56, borderX: 418.8 };
  }

  private sicoobFallbackGeom(width = 595, height = 842): SicoobGeom {
    return {
      frame: this.sicoobFichaFrame(width, height),
      qr: { x: 338, y: 199, w: 75, h: 75 },
      pagador: this.sicoobPagadorMask(),
    };
  }

  private xobjectSize(
    page: {
      node: { Resources: () => { lookup: (name: unknown) => any } | undefined };
      doc: { context: { lookup: (ref: unknown) => any } };
    },
    name: string,
  ): { w: number; h: number } | null {
    try {
      const { PDFName } = require('pdf-lib') as typeof import('pdf-lib');
      const xobj = page.node.Resources()?.lookup(PDFName.of('XObject'));
      if (!xobj?.get) return null;
      const obj = page.doc.context.lookup(xobj.get(PDFName.of(name)));
      const dict = obj?.dict;
      if (!dict?.get) return null;
      const bbox = dict.get(PDFName.of('BBox'));
      if (bbox && typeof bbox.size === 'function' && bbox.size() >= 4) {
        const num = (index: number) => {
          const value = bbox.lookup(index);
          return typeof value?.asNumber === 'function' ? value.asNumber() : Number(value);
        };
        return { w: num(2) - num(0), h: num(3) - num(1) };
      }
      const w = dict.get(PDFName.of('Width'));
      const h = dict.get(PDFName.of('Height'));
      if (w && h) {
        const nw = typeof w.asNumber === 'function' ? w.asNumber() : Number(w);
        const nh = typeof h.asNumber === 'function' ? h.asNumber() : Number(h);
        if (nw > 1 && nh > 1) return { w: nw, h: nh };
      }
    } catch {
      return null;
    }
    return null;
  }

  /** Acha logo, barras e QR no PDF oficial. O Sicoob mudou a posicao desses blocos. */
  private detectSicoobGeom(page: {
    getSize: () => { width: number; height: number };
    node: {
      Contents: () => unknown;
      Resources: () => { lookup: (name: unknown) => any } | undefined;
    };
    doc: { context: { lookup: (ref: unknown) => any } };
  }): SicoobGeom {
    const { width, height } = page.getSize();
    const fallback = this.sicoobFallbackGeom(width, height);
    try {
      const text = this.readPdfContent(page);
      const draws: SicoobBox[] = [];
      const re =
        /q\s+([\d.]+)\s+0\s+0\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+cm\s+\/([A-Za-z0-9]+)\s+Do/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(text))) {
        let w = Number(match[1]);
        let h = Number(match[2]);
        if (w <= 2 && h <= 2) {
          const box = this.xobjectSize(page, match[5]);
          if (box) {
            w = box.w;
            h = box.h;
          }
        }
        draws.push({ x: Number(match[3]), y: Number(match[4]), w, h });
      }
      const logo = draws
        .filter((item) => item.w >= 80 && item.w <= 220 && item.h >= 24 && item.h <= 48 && item.y < 560)
        .sort((a, b) => a.y - b.y)[0];
      const barcode = draws
        .filter((item) => item.w >= 160 && item.h >= 28 && item.h <= 55 && item.y < 180)
        .sort((a, b) => a.y - b.y)[0];
      const qr = draws
        .filter(
          (item) =>
            item.w >= 40 &&
            item.w <= 110 &&
            Math.abs(item.w - item.h) < 8 &&
            item.x > 200 &&
            item.y < 450,
        )
        .sort((a, b) => a.y - b.y)[0];
      if (!logo && !barcode) return fallback;

      const frame = {
        left: 16,
        bottom: barcode ? Math.max(8, barcode.y - 10) : fallback.frame.bottom,
        top: logo
          ? Math.min(height - 4, logo.y + logo.h + 10)
          : fallback.frame.top,
        right: Math.max(220, Math.min(width - 10, 580)),
      };
      if (frame.top - frame.bottom < 200) return fallback;

      const barTop = barcode ? barcode.y + barcode.h : frame.bottom + 40;
      const qrBottom = qr ? qr.y : barTop + 70;
      const maskY = Math.min(barTop + 6, qrBottom - 52);
      const maskTop = Math.min(qrBottom - 8, maskY + 70);
      const pagador = {
        x: 32,
        y: maskY,
        w: 378,
        h: Math.max(48, maskTop - maskY),
        borderX: 418.8,
      };
      return { frame, qr, pagador };
    } catch (err: any) {
      this.logger.warn(`Sicoob layout padrao: ${err?.message || err}`);
      return fallback;
    }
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
      return this.sicoobFichaFrame(width, height);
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

  /** Imagem larga do codigo de barras no PDF da Lytex. O icone quebrado tem 14x16. */
  private pdfLytexTemBarras(pdf: Buffer): boolean {
    const texto = pdf.toString('latin1');
    const re =
      /\/Subtype\s*\/Image[\s\S]{0,240}?\/Width\s+(\d+)[\s\S]{0,40}?\/Height\s+(\d+)/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(texto))) {
      const largura = Number(match[1]);
      const altura = Number(match[2]);
      if (largura >= 400 && altura >= 40 && altura <= 220 && largura / altura >= 4) {
        return true;
      }
    }
    return false;
  }

  private codigoBarras44(valor?: string | null): string | null {
    const digitos = String(valor || '').replace(/\D/g, '');
    if (digitos.length === 44) return digitos;
    if (digitos.length !== 47) return null;
    const campoLivre = `${digitos.slice(4, 9)}${digitos.slice(10, 20)}${digitos.slice(21, 31)}`;
    return `${digitos.slice(0, 4)}${digitos[32]}${digitos.slice(33, 47)}${campoLivre}`;
  }

  private modulosItf(digitos: string): Array<'N' | 'W'> {
    const padrao: Record<string, string> = {
      '0': 'NNWWN',
      '1': 'WNNNW',
      '2': 'NWNNW',
      '3': 'WWNNN',
      '4': 'NNWNW',
      '5': 'WNWNN',
      '6': 'NWWNN',
      '7': 'NNNWW',
      '8': 'WNNWN',
      '9': 'NWNWN',
    };
    const mods: Array<'N' | 'W'> = ['N', 'N', 'N', 'N'];
    for (let i = 0; i < digitos.length; i += 2) {
      const barras = padrao[digitos[i]];
      const espacos = padrao[digitos[i + 1]];
      if (!barras || !espacos) return [];
      for (let k = 0; k < 5; k += 1) {
        mods.push(barras[k] as 'N' | 'W', espacos[k] as 'N' | 'W');
      }
    }
    mods.push('W', 'N', 'N');
    return mods;
  }

  /**
   * A Lytex deixa um icone no lugar das barras. Desenha o ITF dos 44 digitos
   * na faixa em branco abaixo da frase "Use esse codigo de barras".
   */
  private async stampLytexCodigoBarras(
    pdfBuffer: Buffer,
    parcela: CarneParcela,
  ): Promise<Buffer> {
    if (this.pdfLytexTemBarras(pdfBuffer)) return pdfBuffer;
    const digitos = this.codigoBarras44(parcela.boleto_barcode);
    const mods = digitos ? this.modulosItf(digitos) : [];
    if (!digitos || mods.length < 10) {
      this.logger.warn(`Lytex sem digitos para barras fatura=#${parcela.invoice_id}`);
      return pdfBuffer;
    }

    const { PDFDocument, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const preto = rgb(0, 0, 0);
    const branco = rgb(1, 1, 1);
    const estreito = 1;
    const largo = 3;
    let unidades = 0;
    for (const mod of mods) unidades += mod === 'W' ? largo : estreito;

    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      if (height < 600 || width < 400) continue;
      const sx = width / 612;
      const sy = height / 792;
      page.drawRectangle({
        x: 288 * sx,
        y: 74 * sy,
        width: 36 * sx,
        height: 22 * sy,
        color: branco,
      });
      const faixaX = 32 * sx;
      const faixaY = 14 * sy;
      const faixaW = 548 * sx;
      const faixaH = 54 * sy;
      page.drawRectangle({
        x: faixaX,
        y: faixaY,
        width: faixaW,
        height: faixaH,
        color: branco,
      });
      const quiet = 10;
      const modulo = faixaW / (unidades + quiet * 2);
      let x = faixaX + quiet * modulo;
      const y = faixaY + 2 * sy;
      const barraH = faixaH - 4 * sy;
      for (let i = 0; i < mods.length; i += 1) {
        const largura = (mods[i] === 'W' ? largo : estreito) * modulo;
        if (i % 2 === 0) {
          page.drawRectangle({ x, y, width: largura, height: barraH, color: preto });
        }
        x += largura;
      }
    }

    return Buffer.from(await doc.save());
  }

  private async guardarOficial(
    slug: string,
    invoiceId: number | undefined,
    source: string,
    buffer: Buffer,
  ): Promise<void> {
    if (!invoiceId || !/^https?:\/\//i.test(String(source || ''))) return;
    await this.boletoStorageWriter.gravarArquivo(slug, invoiceId, buffer);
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
      const urls = this.efiPdfCandidateUrls(raw);
      let lastError: unknown;
      for (const url of urls) {
        try {
          return await this.downloadPdfWithRetry(url, label);
        } catch (error) {
          lastError = error;
        }
      }
      const message =
        lastError instanceof Error ? lastError.message : String(lastError || 'download falhou');
      throw new Error(message);
    }

    const buf = Buffer.from(raw, 'base64');
    this.assertPdfMagic(buf, label);
    return buf;
  }

  private isRetryablePdfDownload(error: unknown): boolean {
    const err = error as {
      code?: string;
      message?: string;
      response?: { status?: number };
    };
    const status = Number(err?.response?.status || 0);
    if (status === 502 || status === 503 || status === 504) return true;
    const code = String(err?.code || '');
    if (['ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED', 'EAI_AGAIN'].includes(code)) {
      return true;
    }
    return /status code 50[234]/i.test(String(err?.message || ''));
  }

  private async downloadPdfWithRetry(url: string, label: string): Promise<Buffer> {
    const attempts = 3;
    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const res = await axios.get<ArrayBuffer>(url, {
          responseType: 'arraybuffer',
          timeout: 20000,
          maxRedirects: 5,
          validateStatus: (status) => status >= 200 && status < 400,
          headers: {
            Accept: 'application/pdf,*/*',
            'User-Agent': 'Provix-ISP/carne-pdf',
          },
        });
        const buf = Buffer.from(res.data);
        this.assertPdfMagic(buf, label);
        return buf;
      } catch (error) {
        lastError = error;
        if (attempt >= attempts || !this.isRetryablePdfDownload(error)) {
          throw error instanceof Error ? error : new Error(String(error));
        }
        const waitMs = 400 * 2 ** (attempt - 1);
        this.logger.warn(
          `${label}: ${url} falhou (${error instanceof Error ? error.message : String(error)}) — nova tentativa em ${waitMs}ms`,
        );
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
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
      // Ficha: cobre o endereco original do pagador, sem atingir barras nem QR.
      const mask = this.detectSicoobGeom(page).pagador;
      stamp(height - mask.y - mask.h, mask.x, mask.w, 230, mask.h, mask.borderX);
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
    geom?: SicoobGeom,
  ) {
    const frame = geom?.frame || this.sicoobFichaFrame();
    const mask = geom?.pagador || this.sicoobPagadorMask();
    const scaleX = drawW / (frame.right - frame.left);
    const scaleY = drawH / (frame.top - frame.bottom);
    const x = drawX + (mask.x - frame.left) * scaleX;
    const y = drawY + (mask.y - frame.bottom) * scaleY;
    const width = mask.w * scaleX;
    const height = mask.h * scaleY;
    const borderX = drawX + (mask.borderX - frame.left) * scaleX;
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

  private readPdfContent(page: {
    node: { Contents: () => unknown };
    doc: { context: { lookup: (ref: unknown) => unknown } };
  }): string {
    const ctx = page.doc.context;
    const chunks: Uint8Array[] = [];
    const visit = (node: unknown) => {
      if (!node) return;
      const stream = node as { getContents?: () => Uint8Array };
      if (typeof stream.getContents === 'function') {
        chunks.push(stream.getContents());
        return;
      }
      const looked = ctx.lookup(node) as {
        getContents?: () => Uint8Array;
        size?: () => number;
        lookup?: (index: number) => unknown;
      };
      if (!looked || looked === node) return;
      if (typeof looked.getContents === 'function') {
        chunks.push(looked.getContents());
        return;
      }
      if (typeof looked.size === 'function' && typeof looked.lookup === 'function') {
        for (let i = 0; i < looked.size(); i += 1) visit(looked.lookup(i));
      }
    };
    visit(page.node.Contents());
    return chunks.map((chunk) => Buffer.from(chunk).toString('latin1')).join('\n');
  }

  /** JPEG do QR da ficha e do codigo de barras, para redesenhar sem achatar. */
  private sicoobRasterAssets(page: {
    node: {
      Contents: () => unknown;
      Resources: () => { lookup: (name: unknown) => unknown } | undefined;
    };
    doc: { context: { lookup: (ref: unknown) => unknown } };
  }): { qr?: Uint8Array; barcode?: Uint8Array } {
    try {
      const { PDFName } = require('pdf-lib') as typeof import('pdf-lib');
      const resources = page.node.Resources();
      const xobj = resources?.lookup(PDFName.of('XObject')) as {
        entries?: () => Iterable<[unknown, unknown]>;
      } | undefined;
      if (!xobj?.entries) return {};
      const images = new Map<string, { w: number; h: number; bytes: Uint8Array; jpeg: boolean }>();
      for (const [name, ref] of xobj.entries()) {
        const obj = page.doc.context.lookup(ref) as {
          dict?: { get: (key: unknown) => { toString: () => string } | undefined };
          getContents?: () => Uint8Array;
        };
        const dict = obj?.dict;
        if (!dict?.get || !obj.getContents) continue;
        if (String(dict.get(PDFName.of('Subtype'))) !== '/Image') continue;
        const filter = String(dict.get(PDFName.of('Filter')) || '');
        const raw = obj.getContents();
        images.set(String(name).replace(/^\//, ''), {
          w: Number(dict.get(PDFName.of('Width'))),
          h: Number(dict.get(PDFName.of('Height'))),
          bytes: Uint8Array.from(raw),
          jpeg: filter.includes('DCT'),
        });
      }
      const text = this.readPdfContent(page);
      const re =
        /q\s+([\d.]+)\s+0\s+0\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+cm\s+\/([A-Za-z0-9]+)\s+Do/g;
      let qr: Uint8Array | undefined;
      let barcode: Uint8Array | undefined;
      let qrY = Number.POSITIVE_INFINITY;
      let match: RegExpExecArray | null;
      while ((match = re.exec(text))) {
        const img = images.get(match[5]);
        if (!img?.jpeg) continue;
        const y = Number(match[4]);
        if (img.w >= 200 && img.h >= 200 && Math.abs(img.w - img.h) < 30 && y < 400 && y < qrY) {
          qr = img.bytes;
          qrY = y;
        }
        if (img.w >= 200 && img.h >= 20 && img.h <= 80 && y < 120) {
          barcode = img.bytes;
        }
      }
      return { qr, barcode };
    } catch (err: any) {
      this.logger.warn(`Sicoob raster ignorado: ${err?.message || err}`);
      return {};
    }
  }

  private async embedSicoobJpeg(
    out: { embedJpg: (bytes: Uint8Array) => Promise<unknown> },
    bytes?: Uint8Array,
  ) {
    if (!bytes?.length) return undefined;
    try {
      return await out.embedJpg(bytes);
    } catch (err: any) {
      this.logger.warn(`Sicoob JPEG ignorado: ${err?.message || err}`);
      return undefined;
    }
  }

  private paintSicoobSlipGraphics(
    page: any,
    rgb: (r: number, g: number, b: number) => unknown,
    drawX: number,
    drawY: number,
    drawW: number,
    drawH: number,
    qr?: { width: number; height: number },
    geom?: SicoobGeom,
  ) {
    if (!qr || !geom?.qr) return;
    const frame = geom.frame;
    const scaleX = drawW / (frame.right - frame.left);
    const scaleY = drawH / (frame.top - frame.bottom);
    const box = geom.qr;
    const slot = {
      x: drawX + (box.x - frame.left) * scaleX,
      y: drawY + (box.y - frame.bottom) * scaleY,
      width: box.w * scaleX,
      height: box.h * scaleY,
    };
    const size = Math.min(slot.width, slot.height);
    const x = slot.x + (slot.width - size) / 2;
    const y = slot.y + (slot.height - size) / 2;
    const white = rgb(1, 1, 1);
    page.drawRectangle({
      x: slot.x - 1,
      y: slot.y - 1,
      width: slot.width + 2,
      height: slot.height + 2,
      color: white,
    });
    page.drawImage(qr, { x, y, width: size, height: size });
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
    type SlipImage = Awaited<ReturnType<typeof out.embedJpg>>;
    type PendingSlip = {
      slip: EmbeddedSlip;
      layout: CarneSlipLayout;
      qr?: SlipImage;
      barcode?: SlipImage;
      geom?: SicoobGeom;
    };
    const pendingSlips: PendingSlip[] = [];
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
      items: { slip: EmbeddedSlip; qr?: SlipImage; geom?: SicoobGeom }[],
      coverCount = 0,
      perPage = 3,
    ) => {
      const gap = 2;
      const marginX = 6;
      const marginY = 4;
      const maxW = a4Width - marginX * 2;
      const slotHeight = (a4Height - marginY * 2 - gap * (perPage - 1)) / perPage;
      let cursorTop = a4Height - marginY;
      for (let idx = 0; idx < items.length; idx += 1) {
        const item = items[idx];
        const el = item.slip;
        const isCover = idx < coverCount;
        let drawW: number;
        let drawH: number;
        let drawX: number;
        if (isCover) {
          const slipsAfter = Math.max(0, items.length - coverCount);
          const reserved = slipsAfter * (slotHeight + gap);
          const maxCoverH = a4Height - marginY * 2 - reserved;
          let scale = Math.min(maxW / el.width, 1);
          if (el.height * scale > maxCoverH && maxCoverH > 80) {
            scale = maxCoverH / el.height;
          }
          drawW = el.width * scale;
          drawH = el.height * scale;
          drawX = (a4Width - drawW) / 2;
        } else {
          // Preenche a largura da folha e o terco vertical. A escala uniforme
          // deixava a ficha estreita no centro e o QR pequeno.
          drawW = maxW;
          drawH = slotHeight;
          drawX = marginX;
        }
        const drawY = cursorTop - drawH;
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
            item.geom,
          );
        }
        if (!isCover) {
          this.paintSicoobSlipGraphics(
            page,
            rgb,
            drawX,
            drawY,
            drawW,
            drawH,
            item.qr,
            item.geom,
          );
        }
        cursorTop = drawY - gap;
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
          drawSicoobColumn(page, group, 0, perPage);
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
        const packed: { slip: EmbeddedSlip; qr?: SlipImage; geom?: SicoobGeom }[] = [
          { slip: coverEmbedded },
          first,
        ];
        while (packed.length < perPage && pendingSlips.length) {
          packed.push(pendingSlips.shift()!);
        }
        drawSicoobColumn(page, packed, 1, perPage);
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
      const geoms =
        slipLayout === 'sicoob-slip' ? pages.map((page) => this.detectSicoobGeom(page)) : [];
      const boxes = pages.map((page, index) => {
        if (geoms[index]) return geoms[index].frame;
        const { width, height } = page.getSize();
        return this.slipClipBox(width, height, slipLayout);
      });
      const embedded = await out.embedPages(pages, boxes);
      const assets =
        slipLayout === 'sicoob-slip'
          ? await Promise.all(
              pages.map(async (page) => {
                const raster = this.sicoobRasterAssets(page);
                return {
                  qr: await this.embedSicoobJpeg(out, raster.qr),
                };
              }),
            )
          : [];
      pendingSlips.push(
        ...embedded.map((slip, index) => ({
          slip,
          layout: slipLayout,
          qr: assets[index]?.qr as PendingSlip['qr'],
          geom: geoms[index],
        })),
      );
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

  private async renderPrintPdf(slug: string, data: CarnePrintData): Promise<Buffer> {
    const parcelas = data.parcelas as CarneParcela[];
    const includeCover = data.include_cover !== false;

    if (
      !includeCover &&
      parcelas.length === 1 &&
      this.isOfficialPdfSource(await this.officialPdfSource(slug, parcelas[0]))
    ) {
      const source = await this.officialPdfSource(slug, parcelas[0]);
      const label = `Fatura #${parcelas[0].invoice_id}`;
      try {
        let buffer = await this.loadBoletoPdfBuffer(source, label);
        await this.guardarOficial(slug, parcelas[0].invoice_id, source, buffer);
        if (this.partLayout(source, parcelas[0].gateway) === 'sicoob-slip') {
            buffer = await this.stampSicoobPagadorAddress(buffer, data.cover);
        }
        if (String(parcelas[0].gateway || '').toLowerCase() === 'lytex') {
          buffer = await this.stampLytexCodigoBarras(buffer, parcelas[0]);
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
      const source = await this.officialPdfSource(slug, parcela);
      if (this.isOfficialPdfSource(source)) {
        await flushInternal();
        const label = `Parcela ${parcela.numero} (fatura #${parcela.invoice_id})`;
        try {
          let buffer = await this.loadBoletoPdfBuffer(source, label);
          await this.guardarOficial(slug, parcela.invoice_id, source, buffer);
          const layout = this.partLayout(source, parcela.gateway);
          if (layout === 'sicoob-slip') {
            buffer = await this.stampSicoobPagadorAddress(buffer, data.cover);
          }
          if (String(parcela.gateway || '').toLowerCase() === 'lytex') {
            buffer = await this.stampLytexPixQrOnFicha(buffer, parcela);
            buffer = await this.stampLytexCodigoBarras(buffer, parcela);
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
      const buffer = await this.renderPrintPdf(slug, { ...data, include_cover: false });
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
      const buffer = await this.renderPrintPdf(slug, { ...data, include_cover: false });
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
