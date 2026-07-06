import type { CarneCoverData } from '@/components/clients/CarneCover';

type BoletoData = {
  invoice_id: string | number;
  client_name: string;
  client_document?: string;
  client_address?: string;
  plan_name: string;
  description?: string;
  amount: number;
  due_date: string;
  fine_percent?: number;
  daily_interest_percent?: number;
  pix_qrcode?: string;
  pix_qrcode_image?: string;
  provider_trade_name?: string;
  provider_name?: string;
  provider_cnpj?: string;
  provider_phone?: string;
  provider_logo?: string;
  parcela_numero?: number;
};

const formatMoney = (v: number) =>
  `R$ ${parseFloat(String(v)).toFixed(2).replace('.', ',')}`;

const formatDate = (d: string) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR') : '—';

function resolveLogoUrl(logo?: string): string {
  if (!logo) return '';
  if (logo.startsWith('http')) return logo;
  if (typeof window !== 'undefined') return `${window.location.origin}${logo}`;
  return logo;
}

function renderCoverHtml(cover: CarneCoverData): string {
  const displayName = cover.provider_trade_name || cover.provider_name || 'Provedor';
  const logoUrl = resolveLogoUrl(cover.provider_logo);
  const logoImg = logoUrl
    ? `<img src="${logoUrl}" style="height:60px;margin-bottom:16px;object-fit:contain" />`
    : '';

  const rows = [
    ['Cliente', cover.client_name],
    ['CPF/CNPJ', cover.client_document],
    ['Endereco', cover.client_address ? `${cover.client_address}, ${cover.client_number || ''}` : ''],
    ['Bairro', cover.client_neighborhood],
    ['Cidade/UF', cover.client_city ? `${cover.client_city} - ${cover.client_state || ''}` : ''],
    ['CEP', cover.client_zip],
  ]
    .map(
      ([l, v]) =>
        `<div style="display:flex;gap:8px;border-bottom:0.5px solid #eee;padding:6px 0;font-size:13px">
          <span style="color:#555;width:100px">${l}:</span>
          <span style="font-weight:500">${v || '—'}</span>
        </div>`,
    )
    .join('');

  const summary = [
    ['Plano', cover.plan_name],
    ['Valor mensal', formatMoney(cover.monthly_amount)],
    ['Vencimento', `Todo dia ${cover.due_day}`],
    ['Total de parcelas', `${cover.months} parcelas`],
    ['Valor total', formatMoney(cover.total_value)],
  ]
    .map(
      ([l, v]) =>
        `<div style="display:flex;justify-content:space-between;border-bottom:0.5px solid #e5e7eb;padding:6px 0;font-size:13px">
          <span style="color:#555">${l}</span><span style="font-weight:500">${v}</span>
        </div>`,
    )
    .join('');

  const propNote = cover.is_proportional
    ? '<div style="color:#ca8a04;margin-bottom:8px">* Primeira parcela proporcional ao periodo de ativacao</div>'
    : '';

  return `
    <div style="font-family:Arial,sans-serif;padding:32px;max-width:600px;color:#111">
      ${logoImg}
      <div style="font-size:18px;font-weight:bold;color:#DC2626">${displayName}</div>
      <div style="font-size:12px;color:#555;margin-bottom:24px">
        ${cover.provider_cnpj ? `CNPJ: ${cover.provider_cnpj}` : ''}
        ${cover.provider_phone ? ` · Tel: ${cover.provider_phone}` : ''}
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
  `;
}

function renderBoletoHtml(b: BoletoData): string {
  const displayName = b.provider_trade_name || b.provider_name || 'Provedor';
  const logoUrl = resolveLogoUrl(b.provider_logo);
  const logoImg = logoUrl
    ? `<img src="${logoUrl}" style="width:28px;height:28px;border-radius:3px;object-fit:contain;flex-shrink:0" />`
    : `<div style="width:28px;height:28px;border-radius:3px;background:#eee;flex-shrink:0"></div>`;

  const refLine = b.description || `Parcela ${b.parcela_numero || '—'}`;
  const finePercent = b.fine_percent != null ? b.fine_percent : null;
  const interestPercent = b.daily_interest_percent != null ? b.daily_interest_percent : null;
  const showFineLine = finePercent != null && interestPercent != null;

  return `
    <div style="width:20cm;height:8cm;padding:4mm;box-sizing:border-box;font-family:Arial,sans-serif;font-size:9px;display:flex;flex-direction:column;gap:6px;">
      <div style="display:flex;align-items:center;gap:8px;">
        ${logoImg}
        <div>
          <div style="font-size:12px;font-weight:bold;line-height:1.2">${displayName}</div>
          <div style="font-size:9px;line-height:1.3">
            ${b.provider_cnpj ? `CNPJ: ${b.provider_cnpj}` : ''}${b.provider_cnpj && b.provider_phone ? ' &middot; ' : ''}${b.provider_phone ? `Tel: ${b.provider_phone}` : ''}
          </div>
        </div>
      </div>
      <div style="border-top:1.5px solid #333"></div>
      <div style="display:flex;gap:16px;flex:1;align-items:stretch">
        <div style="flex:1.7;font-size:9px;line-height:1.5">
          <div style="font-size:9px;font-weight:bold;margin-bottom:3px">BOLETO DE COBRANCA</div>
          <div><strong>Cliente:</strong> ${b.client_name}</div>
          ${b.client_document ? `<div><strong>CPF/CNPJ:</strong> ${b.client_document}</div>` : ''}
          <div><strong>Plano:</strong> ${b.plan_name}</div>
          ${b.client_address ? `<div><strong>Endereco:</strong> ${b.client_address}</div>` : ''}
          <div><strong>Ref:</strong> ${refLine}</div>
          ${showFineLine ? `<div style="color:#555">Multa ${finePercent}% + Juros ${interestPercent}% a.d. apos vencimento</div>` : ''}
        </div>
        <div style="width:130px;flex-shrink:0;text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:4px">
          <div style="font-size:16px;font-weight:bold">${formatMoney(b.amount)}</div>
          <div style="font-size:9px"><strong>Vencimento:</strong><br/>${formatDate(b.due_date)}</div>
          <div style="border:1px solid #ddd;border-radius:4px;padding:5px;text-align:center;margin-top:2px">
            ${b.pix_qrcode_image ? `<img src="${b.pix_qrcode_image}" style="width:72px;height:72px" />` : ''}
            <div style="font-size:6px;font-weight:bold;margin-top:3px">PAGUE COM PIX</div>
          </div>
        </div>
      </div>
      <div>
        <div style="font-size:8px;font-weight:bold;margin-bottom:2px">Copia e cola:</div>
        <div style="font-size:7px;word-break:break-all;font-family:monospace;background:#f9f9f9;padding:4px;border:1px solid #ddd">
          ${b.pix_qrcode || '—'}
        </div>
      </div>
    </div>
  `;
}

export function printCarneCompleto(
  clientName: string,
  cover: CarneCoverData,
  boletos: BoletoData[],
) {
  const win = window.open('', '_blank');
  if (!win) {
    alert('Permita pop-ups para imprimir o carne');
    return;
  }

  const boletoPages = boletos
    .map(
      (b, i) =>
        `<div class="${i < boletos.length - 1 ? 'page-break' : ''}">${renderBoletoHtml(b)}</div>`,
    )
    .join('');

  win.document.write(`
    <html>
    <head>
      <title>Carne de Pagamento — ${clientName}</title>
      <style>
        @page { size: 20cm 8cm; margin: 0; }
        @media print { .page-break { page-break-after: always; } }
        body { font-family: Arial, sans-serif; margin: 0; }
      </style>
    </head>
    <body>
      <div class="page-break">${renderCoverHtml(cover)}</div>
      ${boletoPages}
    </body>
    </html>
  `);

  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 500);
}
