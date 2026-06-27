import { Injectable, BadRequestException } from '@nestjs/common';
import * as QRCode from 'qrcode';
import { PdfService } from '../contract-models/pdf.service';

export interface DanfeContext {
  xml: string;
  chave: string;
  protocolo: string;
  ambiente: string;
  status: string;
  motivoCancelamento?: string | null;
  providerName: string;
  providerCnpj: string;
  providerLogo?: string | null;
  providerTradeName?: string;
  providerPhone?: string;
  providerAddress?: string;
  providerStreet?: string;
  providerNumber?: string;
  providerNeighborhood?: string;
  providerCity?: string;
  providerState?: string;
  providerZip?: string;
  providerIe?: string;
  clientPhone?: string;
  contratoId?: number;
  invoiceDueDate?: string;
  invoiceBoletoBarcode?: string;
  invoicePixQrcode?: string;
  mensagemContribuinte?: string;
  regime?: string;
  aliquotaPis?: number;
  aliquotaCofins?: number;
}

const SIMPLES_NACIONAL_MSG =
  '- Documento emitido por empresa optante pelo Simples Nacional. - Nao gera direito a Credito Fiscal de ICMS, ISS e IPI conforme Lei Complementar 123/2006.';

const PIX_PLACEHOLDER =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

@Injectable()
export class NfcomDanfeService {
  constructor(private readonly pdfService: PdfService) {}

  async generatePdf(ctx: DanfeContext): Promise<Buffer> {
    if (!ctx.xml?.trim()) {
      throw new BadRequestException('XML da NFCom nao disponivel para gerar DANFE');
    }
    const html = await this.buildHtml(ctx);
    return this.pdfService.htmlToPdf(html);
  }

  private xmlTag(xml: string, tag: string): string {
    const re = new RegExp(`<(?:[\\w-]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'i');
    const m = xml.match(re);
    return m?.[1]?.trim() || '';
  }

  private extractSection(xml: string, tag: string): string {
    const re = new RegExp(`<${tag}[^>]*>[\\s\\S]*?</${tag}>`, 'i');
    return xml.match(re)?.[0] || '';
  }

  private esc(s: string): string {
    return (s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private fmtChave(chave: string): string {
    const c = (chave || '').replace(/\D/g, '');
    return c.replace(/(.{4})/g, '$1 ').trim();
  }

  private fmtDoc(doc: string): string {
    const d = (doc || '').replace(/\D/g, '');
    if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    return doc || '';
  }

  private fmtMoney(v: string | number): string {
    const n = typeof v === 'number' ? v : parseFloat(v || '0');
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  private fmtDateTime(iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) {
      const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return `${m[3]}/${m[2]}/${m[1]}`;
      return iso;
    }
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private fmtDateOnly(value: string): string {
    if (!value) return '';
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('pt-BR');
    }
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return value;
  }

  private fmtCompetencia(comp: string): string {
    const raw = (comp || '').replace(/\D/g, '');
    if (raw.length >= 6) {
      const y = raw.length === 6 ? raw.slice(0, 4) : raw.slice(0, 4);
      const m = raw.length === 6 ? raw.slice(4, 6) : raw.slice(5, 7);
      return `${m}/${y}`;
    }
    return comp || '';
  }

  private fmtPeriodo(ini: string, fim: string): string {
    const a = this.fmtDateOnly(ini);
    const b = this.fmtDateOnly(fim);
    if (a && b) return `${a} a ${b}`;
    return a || b || '';
  }

  private enderecoFromBlock(xml: string): string {
    const xlgr = this.xmlTag(xml, 'xLgr');
    const nro = this.xmlTag(xml, 'nro');
    const xbairro = this.xmlTag(xml, 'xBairro');
    const parts = [[xlgr, nro].filter(Boolean).join(', '), xbairro].filter(Boolean);
    return parts.join(' — ');
  }

  private isPlaceholderText(value: string): boolean {
    const normalized = (value || '').trim().toUpperCase();
    return !normalized || normalized === 'NAO INFORMADO' || normalized === 'N/A';
  }

  private isPlaceholderCep(value: string): boolean {
    const digits = (value || '').replace(/\D/g, '');
    return !digits || /^0+$/.test(digits);
  }

  private enderecoFromProvider(ctx: DanfeContext): string {
    const ruaNumero = [ctx.providerStreet, ctx.providerNumber].filter(Boolean).join(', ');
    const parts = [ruaNumero, ctx.providerNeighborhood].filter(Boolean);
    return parts.join(' — ');
  }

  private resolveEmitAddress(ctx: DanfeContext, emitXml: string) {
    const xmlLogradouro = this.xmlTag(emitXml, 'xLgr');
    const xmlCep = this.xmlTag(emitXml, 'CEP');
    const useProvider =
      this.isPlaceholderText(xmlLogradouro) ||
      this.isPlaceholderCep(xmlCep) ||
      !this.enderecoFromBlock(emitXml);

    if (useProvider && ctx.providerStreet) {
      return {
        endereco: this.enderecoFromProvider(ctx) || ctx.providerAddress || '',
        cidade: ctx.providerCity || this.xmlTag(emitXml, 'xMun'),
        uf: ctx.providerState || this.xmlTag(emitXml, 'UF'),
        cep: ctx.providerZip || xmlCep,
        fone: ctx.providerPhone || this.xmlTag(emitXml, 'fone'),
      };
    }

    return {
      endereco: this.enderecoFromBlock(emitXml) || ctx.providerAddress || '',
      cidade: this.xmlTag(emitXml, 'xMun'),
      uf: this.xmlTag(emitXml, 'UF'),
      cep: xmlCep,
      fone: this.xmlTag(emitXml, 'fone') || ctx.providerPhone || '',
    };
  }

  private fmtBarcodeDisplay(barcode: string): string {
    const digits = (barcode || '').replace(/\D/g, '');
    if (!digits) return '';
    return digits.replace(/(\d{5})(?=\d)/g, '$1 ').trim();
  }

  private async buildHtml(ctx: DanfeContext): Promise<string> {
    const xml = ctx.xml;
    const emitXml = this.extractSection(xml, 'emit') || xml;
    const destXml = this.extractSection(xml, 'dest') || xml;
    const assinanteXml = this.extractSection(xml, 'assinante');
    const gFatXml = this.extractSection(xml, 'gFat');
    const totalXml = this.extractSection(xml, 'total');

    const tpAmb = this.xmlTag(xml, 'tpAmb');
    const homologacao = tpAmb === '2' || ctx.ambiente === 'homologacao';
    const cancelada = ctx.status === 'cancelada';

    const nNF = this.xmlTag(xml, 'nNF');
    const serie = this.xmlTag(xml, 'serie');
    const dhEmi = this.fmtDateTime(this.xmlTag(xml, 'dhEmi'));
    const competFat = this.xmlTag(gFatXml || xml, 'CompetFat');
    const competenciaFmt = this.fmtCompetencia(competFat);
    const vNF = this.fmtMoney(this.xmlTag(totalXml || xml, 'vNF'));

    const emitNome = this.xmlTag(emitXml, 'xNome') || ctx.providerName;
    const emitCnpj = this.fmtDoc(this.xmlTag(emitXml, 'CNPJ') || ctx.providerCnpj);
    const emitIe = this.xmlTag(emitXml, 'IE') || ctx.providerIe || '';
    const emitAddr = this.resolveEmitAddress(ctx, emitXml);
    const emitCidade = emitAddr.cidade;
    const emitUf = emitAddr.uf;
    const emitCep = emitAddr.cep;
    const emitFone = emitAddr.fone;
    const emitEndereco = emitAddr.endereco;

    const destNome = this.xmlTag(destXml, 'xNome');
    const destDoc = this.fmtDoc(this.xmlTag(destXml, 'CPF') || this.xmlTag(destXml, 'CNPJ'));
    const destEndereco = this.enderecoFromBlock(destXml);

    const iCodAssinante = this.xmlTag(assinanteXml, 'iCodAssinante');
    const nContrato = this.xmlTag(assinanteXml, 'nContrato') || (ctx.contratoId ? String(ctx.contratoId) : '');
    const dPerUsoIni = this.xmlTag(gFatXml, 'dPerUsoIni');
    const dPerUsoFim = this.xmlTag(gFatXml, 'dPerUsoFim');
    const dVencFat = this.fmtDateOnly(this.xmlTag(gFatXml, 'dVencFat') || ctx.invoiceDueDate || '');

    const vBC = this.fmtMoney(this.xmlTag(totalXml, 'vBC'));
    const vICMS = this.fmtMoney(this.xmlTag(totalXml, 'vICMS'));
    const vIsento = this.fmtMoney(this.xmlTag(totalXml, 'vICMSDeson') || '0');
    const vPIS = this.fmtMoney(this.xmlTag(totalXml, 'vPIS'));
    const vCOFINS = this.fmtMoney(this.xmlTag(totalXml, 'vCOFINS'));
    const vFUST = this.fmtMoney(this.xmlTag(totalXml, 'vFUST') || '0');
    const vFUNTTEL = this.fmtMoney(this.xmlTag(totalXml, 'vFUNTTEL') || '0');

    const chave = ctx.chave || this.xmlTag(xml, 'chNFCom') || '';
    const qrUrl = this.xmlTag(xml, 'qrCodNFCom');

    let qrConsultaImg = PIX_PLACEHOLDER;
    if (qrUrl) {
      try {
        qrConsultaImg = await QRCode.toDataURL(qrUrl, { width: 100, margin: 1 });
      } catch {
        qrConsultaImg = PIX_PLACEHOLDER;
      }
    }

    let pixImg = '';
    if (ctx.invoicePixQrcode) {
      try {
        pixImg = await QRCode.toDataURL(ctx.invoicePixQrcode, { width: 70, margin: 1 });
      } catch {
        pixImg = '';
      }
    }

    const infCpl = this.xmlTag(xml, 'infCpl');
    let infComplementar = infCpl;
    if (!infComplementar && ctx.regime === 'simples') {
      infComplementar = SIMPLES_NACIONAL_MSG;
    }

    const mensagemContribuinte = (ctx.mensagemContribuinte || '').trim();

    const assinanteLines = [
      iCodAssinante ? `Cod. Assinante: ${iCodAssinante}` : '',
      nContrato ? `Contrato: ${nContrato}` : '',
      ctx.clientPhone ? `Telefone: ${ctx.clientPhone}` : '',
      dPerUsoIni || dPerUsoFim ? `Periodo: ${this.fmtPeriodo(dPerUsoIni, dPerUsoFim)}` : '',
    ].filter(Boolean);
    const assinanteInfo = assinanteLines.join('   ');

    const boletoBarcode = ctx.invoiceBoletoBarcode || this.xmlTag(gFatXml, 'codBarras');
    const boletoDisplay = this.fmtBarcodeDisplay(boletoBarcode);
    const barcodeHtml = boletoDisplay
      ? '<div style="height:36px;border:1px solid #000;margin-top:4px;background:repeating-linear-gradient(90deg,#000 0 2px,transparent 2px 4px);"></div>'
      : '';

    const detBlocks = xml.match(/<det[\s\S]*?<\/det>/gi) || [];
    const itemRows = detBlocks.length
      ? detBlocks
          .map((det, i) => {
            const nItem = det.match(/nItem="(\d+)"/i)?.[1] || String(i + 1);
            const cClass = this.xmlTag(det, 'cClass') || nItem;
            const xProd = this.xmlTag(det, 'xProd');
            const cfop = this.xmlTag(det, 'CFOP');
            const uMed = this.xmlTag(det, 'uMed');
            const qFaturada = this.xmlTag(det, 'qFaturada') || '1';
            const vItem = this.fmtMoney(this.xmlTag(det, 'vItem'));
            const vProd = this.fmtMoney(this.xmlTag(det, 'vProd'));
            const pIcms = this.xmlTag(det, 'pICMS') || '0';
            const vBcItem = this.fmtMoney(this.xmlTag(det, 'vBC') || '0');
            const vIcmsItem = this.fmtMoney(this.xmlTag(det, 'vICMS') || '0');
            return `<tr>
              <td class="center">${this.esc(cClass)}</td>
              <td>${this.esc(xProd)}</td>
              <td class="center">${this.esc(cfop)}</td>
              <td class="center">${this.esc(uMed)}</td>
              <td class="center">${this.esc(qFaturada)}</td>
              <td class="right">${this.esc(vItem)}</td>
              <td class="right">${this.esc(vProd)}</td>
              <td class="right">${this.esc(this.fmtMoney(0))}</td>
              <td class="right">${this.esc(vBcItem)}</td>
              <td class="center">${this.esc(pIcms)}%</td>
              <td class="right">${this.esc(vIcmsItem)}</td>
            </tr>`;
          })
          .join('')
      : `<tr><td colspan="11" class="center" style="color:#888">Itens nao encontrados no XML</td></tr>`;

    const logoHtml = ctx.providerLogo
      ? `<img src="${ctx.providerLogo}" alt="Logo" />`
      : '';

    const faixaHomologacao = homologacao
      ? '<div class="faixa-homologacao">SEM VALOR FISCAL — AMBIENTE DE HOMOLOGACAO</div>'
      : '';

    const faixaCancelada = cancelada
      ? `<div class="faixa-cancelada">NOTA FISCAL CANCELADA${ctx.motivoCancelamento ? ` — ${this.esc(ctx.motivoCancelamento)}` : ''}</div>`
      : '';

    const pixHtml = pixImg
      ? `<img src="${pixImg}" alt="PIX" />`
      : '';

    const cepFmt = emitCep ? emitCep.replace(/(\d{5})(\d{3})/, '$1-$2') : '';

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, sans-serif; font-size: 9px; color: #000; background: #fff; }
  .faixa-homologacao {
    background: #fff; border: 2px dashed #999; text-align: center;
    padding: 4px; font-size: 10px; font-weight: bold; margin-bottom: 4px;
  }
  .faixa-cancelada {
    background: #ffcccc; border: 2px solid #cc0000; text-align: center;
    padding: 4px; font-size: 10px; font-weight: bold; color: #cc0000; margin-bottom: 4px;
  }
  .danfe { width: 100%; border: 1px solid #000; }
  .cabecalho { display: flex; border-bottom: 1px solid #000; }
  .cabecalho-logo { width: 140px; min-height: 80px; border-right: 1px solid #000; padding: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .cabecalho-logo img { max-width: 120px; max-height: 50px; object-fit: contain; }
  .cabecalho-titulo { font-size: 8px; text-align: center; margin-top: 4px; color: #333; }
  .cabecalho-emit { flex: 1; padding: 6px 8px; border-right: 1px solid #000; }
  .cabecalho-emit .emit-nome { font-size: 11px; font-weight: bold; }
  .cabecalho-emit .emit-info { font-size: 8px; margin-top: 2px; line-height: 1.35; }
  .cabecalho-qr { width: 120px; padding: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .cabecalho-qr img { width: 100px; height: 100px; }
  .cabecalho-qr .qr-label { font-size: 7px; text-align: center; margin-top: 2px; color: #333; }
  .identificacao { display: flex; border-bottom: 1px solid #000; }
  .id-campo { flex: 1; padding: 4px 6px; border-right: 1px solid #000; }
  .id-campo:last-child { border-right: none; }
  .id-label { font-size: 7px; color: #555; text-transform: uppercase; }
  .id-valor { font-size: 10px; font-weight: bold; }
  .chave-container { border-bottom: 1px solid #000; padding: 3px 6px; text-align: center; }
  .chave-label { font-size: 7px; color: #555; }
  .chave-valor { font-size: 9px; font-weight: bold; letter-spacing: 1px; }
  .faturamento { display: flex; border-bottom: 1px solid #000; }
  .fat-esquerdo { width: 200px; border-right: 1px solid #000; }
  .fat-campo { padding: 3px 6px; border-bottom: 1px solid #000; }
  .fat-campo:last-child { border-bottom: none; }
  .fat-label { font-size: 7px; color: #555; text-transform: uppercase; }
  .fat-valor { font-size: 10px; font-weight: bold; }
  .fat-direito { flex: 1; padding: 4px 6px; min-height: 54px; }
  .fat-direito .contrib-label { font-size: 7px; color: #555; text-transform: uppercase; margin-bottom: 2px; }
  .fat-direito .contrib-texto { font-size: 8px; line-height: 1.4; white-space: pre-wrap; }
  .destinatario { border-bottom: 1px solid #000; padding: 4px 6px; }
  .dest-label { font-size: 7px; color: #555; text-transform: uppercase; }
  .dest-nome { font-size: 11px; font-weight: bold; }
  .dest-info { font-size: 8px; line-height: 1.35; }
  .dest-assinante { font-size: 8px; margin-top: 2px; color: #333; }
  .itens-table { width: 100%; border-collapse: collapse; border-bottom: 1px solid #000; }
  .itens-table th {
    background: #f0f0f0; border: 1px solid #ccc; padding: 3px 4px;
    font-size: 7px; text-align: center; text-transform: uppercase;
  }
  .itens-table td { border: 1px solid #ccc; padding: 3px 4px; font-size: 8px; }
  .itens-table td.center { text-align: center; }
  .itens-table td.right { text-align: right; }
  .totais { display: flex; border-bottom: 1px solid #000; }
  .totais-esquerdo { flex: 1; border-right: 1px solid #000; }
  .tot-linha { display: flex; border-bottom: 1px solid #ccc; }
  .tot-linha:last-child { border-bottom: none; }
  .tot-label { flex: 1; padding: 2px 6px; font-size: 8px; font-weight: bold; background: #f0f0f0; }
  .tot-valor { width: 100px; padding: 2px 6px; font-size: 8px; text-align: right; }
  .totais-tributos { width: 180px; border-right: 1px solid #000; }
  .trib-header { background: #f0f0f0; padding: 2px 6px; font-size: 7px; font-weight: bold; text-align: center; border-bottom: 1px solid #ccc; }
  .trib-linha { display: flex; border-bottom: 1px solid #ccc; }
  .trib-linha:last-child { border-bottom: none; }
  .trib-label { flex: 1; padding: 2px 6px; font-size: 8px; }
  .trib-valor { width: 70px; padding: 2px 6px; font-size: 8px; text-align: right; }
  .totais-fisco { width: 160px; }
  .fisco-header { background: #f0f0f0; padding: 2px 6px; font-size: 7px; font-weight: bold; text-align: center; border-bottom: 1px solid #ccc; }
  .fisco-body { padding: 20px 6px; font-size: 7px; color: #999; text-align: center; }
  .inf-complementar { border-bottom: 1px solid #000; padding: 4px 6px; }
  .inf-label { font-size: 7px; color: #555; text-transform: uppercase; margin-bottom: 2px; }
  .inf-texto { font-size: 8px; line-height: 1.4; }
  .anatel { border-top: 1px solid #000; }
  .anatel-header { background: #f0f0f0; padding: 2px 6px; font-size: 7px; font-weight: bold; text-align: center; border-bottom: 1px solid #000; }
  .anatel-body { display: flex; padding: 6px; gap: 10px; align-items: flex-start; }
  .anatel-debito { width: 120px; font-size: 7px; }
  .anatel-barcode { flex: 1; text-align: center; }
  .anatel-barcode .barcode-numero { font-size: 8px; font-family: monospace; margin-top: 4px; word-break: break-all; }
  .anatel-pix { width: 80px; text-align: center; }
  .anatel-pix img { width: 70px; height: 70px; }
  .anatel-pix .pix-label { font-size: 7px; margin-top: 2px; }
</style>
</head>
<body>

${faixaHomologacao}
${faixaCancelada}

<div class="danfe">

  <div class="cabecalho">
    <div class="cabecalho-logo">
      ${logoHtml}
      <div class="cabecalho-titulo">
        <strong>DANFE-COM</strong><br>
        Documento Auxiliar da Nota Fiscal<br>
        Fatura de Servicos de<br>
        Comunicacao Eletronica<br>
        Modelo 62
      </div>
    </div>
    <div class="cabecalho-emit">
      <div class="emit-nome">${this.esc(emitNome)}</div>
      <div class="emit-info">
        CNPJ: ${this.esc(emitCnpj)} — IE: ${this.esc(emitIe)}<br>
        ${this.esc(emitEndereco)}<br>
        ${this.esc(emitCidade)} / ${this.esc(emitUf)} — CEP ${this.esc(cepFmt)}<br>
        ${emitFone ? this.esc(emitFone) : ''}
      </div>
    </div>
    <div class="cabecalho-qr">
      <img src="${qrConsultaImg}" alt="QR Code NFCom">
      <div class="qr-label">CONSULTA</div>
    </div>
  </div>

  <div class="identificacao">
    <div class="id-campo">
      <div class="id-label">NUMERO / SERIE</div>
      <div class="id-valor">${this.esc(nNF)} / ${this.esc(serie)}</div>
    </div>
    <div class="id-campo">
      <div class="id-label">DATA DE EMISSAO</div>
      <div class="id-valor">${this.esc(dhEmi)}</div>
    </div>
    <div class="id-campo">
      <div class="id-label">COMPETENCIA (ANO/MES)</div>
      <div class="id-valor">${this.esc(competenciaFmt)}</div>
    </div>
    <div class="id-campo">
      <div class="id-label">PROTOCOLO DE AUTORIZACAO</div>
      <div class="id-valor">${this.esc(ctx.protocolo || '—')}</div>
    </div>
  </div>

  <div class="chave-container">
    <div class="chave-label">CHAVE DE ACESSO</div>
    <div class="chave-valor">${this.esc(this.fmtChave(chave))}</div>
  </div>

  <div class="faturamento">
    <div class="fat-esquerdo">
      <div class="fat-campo">
        <div class="fat-label">REFERENCIA (ANO/MES)</div>
        <div class="fat-valor">${this.esc(competenciaFmt)}</div>
      </div>
      <div class="fat-campo">
        <div class="fat-label">VENCIMENTO</div>
        <div class="fat-valor">${this.esc(dVencFat)}</div>
      </div>
      <div class="fat-campo">
        <div class="fat-label">TOTAL A PAGAR</div>
        <div class="fat-valor">${this.esc(vNF)}</div>
      </div>
    </div>
    <div class="fat-direito">
      <div class="contrib-label">AREA DO CONTRIBUINTE</div>
      <div class="contrib-texto">${this.esc(mensagemContribuinte)}</div>
    </div>
  </div>

  <div class="destinatario">
    <div class="dest-label">CLIENTE / DESTINATARIO</div>
    <div class="dest-nome">${this.esc(destNome)}</div>
    <div class="dest-info">
      CPF/CNPJ: ${this.esc(destDoc)}<br>
      ${this.esc(destEndereco)}
    </div>
    <div class="dest-assinante">${this.esc(assinanteInfo)}</div>
  </div>

  <table class="itens-table">
    <thead>
      <tr>
        <th style="width:50px">COD.</th>
        <th>ITENS</th>
        <th style="width:40px">CFOP</th>
        <th style="width:30px">UN</th>
        <th style="width:35px">QTD</th>
        <th style="width:70px">V. UNIT.</th>
        <th style="width:70px">TOTAL</th>
        <th style="width:60px">PIS/COFINS</th>
        <th style="width:60px">BC. ICMS</th>
        <th style="width:35px">ALIQ</th>
        <th style="width:60px">V. ICMS</th>
      </tr>
    </thead>
    <tbody>${itemRows}</tbody>
  </table>

  <div class="totais">
    <div class="totais-esquerdo">
      <div class="tot-linha">
        <div class="tot-label">VALOR NFF</div>
        <div class="tot-valor">${this.esc(vNF)}</div>
      </div>
      <div class="tot-linha">
        <div class="tot-label">TOTAL BC ICMS</div>
        <div class="tot-valor">${this.esc(vBC)}</div>
      </div>
      <div class="tot-linha">
        <div class="tot-label">VALOR ICMS</div>
        <div class="tot-valor">${this.esc(vICMS)}</div>
      </div>
      <div class="tot-linha">
        <div class="tot-label">VALOR ISENTO</div>
        <div class="tot-valor">${this.esc(vIsento)}</div>
      </div>
      <div class="tot-linha">
        <div class="tot-label">VALOR OUTROS</div>
        <div class="tot-valor">${this.esc(this.fmtMoney(0))}</div>
      </div>
    </div>
    <div class="totais-tributos">
      <div class="trib-header">INFORMACOES DOS TRIBUTOS</div>
      <div class="trib-linha">
        <div class="trib-label">TRIBUTO</div>
        <div class="trib-valor">VALOR</div>
      </div>
      <div class="trib-linha">
        <div class="trib-label">PIS</div>
        <div class="trib-valor">${this.esc(vPIS)}</div>
      </div>
      <div class="trib-linha">
        <div class="trib-label">COFINS</div>
        <div class="trib-valor">${this.esc(vCOFINS)}</div>
      </div>
      <div class="trib-linha">
        <div class="trib-label">FUST</div>
        <div class="trib-valor">${this.esc(vFUST)}</div>
      </div>
      <div class="trib-linha">
        <div class="trib-label">FUNTTEL</div>
        <div class="trib-valor">${this.esc(vFUNTTEL)}</div>
      </div>
    </div>
    <div class="totais-fisco">
      <div class="fisco-header">RESERVADO AO FISCO</div>
      <div class="fisco-body">USO EXCLUSIVO DO FISCO</div>
    </div>
  </div>

  <div class="inf-complementar">
    <div class="inf-label">INFORMACOES COMPLEMENTARES</div>
    <div class="inf-texto">${this.esc(infComplementar)}</div>
  </div>

  <div class="anatel">
    <div class="anatel-header">AREA DO CONTRIBUINTE E DETERMINACOES DA ANATEL</div>
    <div class="anatel-body">
      <div class="anatel-debito">
        <strong>Nº IDENTIFICADOR DE<br>DEBITO AUTOMATICO</strong>
      </div>
      <div class="anatel-barcode">
        <strong>CODIGO DE BARRAS</strong>
        ${barcodeHtml}
        <div class="barcode-numero">${this.esc(boletoDisplay)}</div>
      </div>
      <div class="anatel-pix">
        ${pixHtml}
        <div class="pix-label">PIX</div>
      </div>
    </div>
    <div class="anatel-header">AREA DO CONTRIBUINTE E DETERMINACOES DA ANATEL</div>
  </div>

</div>
</body>
</html>`;
  }
}
