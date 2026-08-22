function esc(s: unknown): string {
  if (s == null || s === '') return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDateTime(v: string | null | undefined): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleString('pt-BR');
}

function fmtTime(v: string | null | undefined): string {
  if (!v) return '—';
  if (/^\d{2}:\d{2}/.test(String(v))) return esc(v).slice(0, 5);
  return fmtDateTime(v);
}

function shortContractId(id: string | null | undefined): string {
  if (!id) return '—';
  const s = String(id);
  return s.length > 12 ? `…${s.slice(-8)}` : s;
}

function resolvePrintInstallation(data: any): {
  formatted: string;
  cityLine: string;
  source: string;
} {
  if (data?.resolved_installation_formatted) {
    const r = data.resolved_installation || {};
    return {
      formatted: String(data.resolved_installation_formatted),
      cityLine: '',
      source: String(data.resolved_installation_source || r.source || ''),
    };
  }

  const sameAsClient = !(
    data?.install_address_same_as_client === false
    || data?.install_address_same_as_client === 0
    || data?.install_address_same_as_client === '0'
  );
  if (!sameAsClient && data?.install_address_street) {
    const line = [
      data.install_address_street,
      data.install_address_number,
      data.install_address_complement,
      data.install_address_neighborhood,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      formatted: line,
      cityLine: [data.install_address_city, data.install_address_state].filter(Boolean).join(' / '),
      source: 'contract',
    };
  }

  if (data?.installation_address) {
    return { formatted: String(data.installation_address), cityLine: '', source: 'legacy' };
  }

  const line = [
    data.address_street,
    data.address_number,
    data.address_complement,
    data.address_neighborhood,
  ]
    .filter(Boolean)
    .join(', ');
  return {
    formatted: line,
    cityLine: [data.address_city, data.address_state].filter(Boolean).join(' / '),
    source: 'client',
  };
}

function field(label: string, value: unknown) {
  const v = value == null || value === '' ? '—' : esc(value);
  return `<div class="field"><span class="lbl">${label}</span><span class="val">${v}</span></div>`;
}

/** Área pautada para preenchimento manual (mínimo 6 linhas). */
function notesLines(content: unknown, lineCount = 6): string {
  const parts =
    content == null || content === ''
      ? []
      : String(content).split(/\r?\n/).slice(0, lineCount);
  const rows = Array.from({ length: lineCount }, (_, i) => {
    const text = i < parts.length ? esc(parts[i]) : '';
    return `<div class="notes-line">${text || '&nbsp;'}</div>`;
  });
  return `<div class="notes-area">${rows.join('')}</div>`;
}

function logoUrl(path: string | null | undefined): string {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  const api = process.env.NEXT_PUBLIC_API_URL || '';
  const base = api.replace(/\/api\/?$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function openServiceOrderPrint(data: any) {
  const services = data.services_done || {};
  const equipment = Array.isArray(data.equipment) ? data.equipment : [];

  const serviceLabels: Record<string, string> = {
    instalacao: 'Instalação de Acesso',
    mudanca_endereco: 'Mudança de endereço',
    troca: 'Troca de equipamento',
    refeito_conector: 'Refeito conector',
    fonte_queimada: 'Fonte queimada',
    mal_contato_fonte: 'Mal contato na fonte',
    problema_so: 'Problema no S.O.',
    configurar_roteador: 'Configurar roteador',
    conectar_torre: 'Conectar à torre',
    problema_navegador: 'Problema no navegador',
    problema_rede: 'Problema na rede do cliente',
    outros: 'Outros',
  };

  const servicesHtml = Object.entries(serviceLabels)
    .map(
      ([key, label]) =>
        `<label class="check"><span class="box">${services[key] ? '✓' : ''}</span>${esc(label)}</label>`,
    )
    .join('');

  const equipRows = equipment.length
    ? equipment
        .map(
          (e: any, i: number) =>
            `<tr><td>${i + 1}</td><td>${esc(e.item || '—')}</td><td class="c">${esc(e.qty || '—')}</td><td>${esc(e.unit || '—')}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="empty">Nenhum item registrado</td></tr>';

  const resolvedInstall = resolvePrintInstallation(data);
  const address = resolvedInstall.formatted;
  const cityLine = resolvedInstall.cityLine;
  const installLabel =
    resolvedInstall.source === 'contract' || resolvedInstall.source === 'legacy'
      ? 'Endereço de instalação'
      : 'Endereço';
  const contact = [data.phone, data.whatsapp && data.whatsapp !== data.phone ? data.whatsapp : null]
    .filter(Boolean)
    .join(' · ');

  const logoSrc = logoUrl(data.provider_logo_url);
  const logo = logoSrc
    ? `<img src="${esc(logoSrc)}" alt="" class="logo" onerror="this.style.display='none'"/>`
    : '';

  const providerDisplay =
    esc(data.provider_trade_name || data.provider_name || 'Provedor');

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<title>OS ${esc(data.number)}</title>
<style>
  * { box-sizing: border-box; }
  html {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
  }
  body {
    margin: 0;
    padding: 16px 0;
    width: 100%;
    min-height: 100%;
    font-family: 'Segoe UI', system-ui, Arial, sans-serif;
    font-size: 10.5pt;
    line-height: 1.35;
    color: #1a1a1a;
    background: #e2e8f0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
  }
  .page {
    width: 190mm;
    max-width: calc(100vw - 24px);
    flex: 0 0 auto;
    padding: 12mm 14mm;
    background: #fff;
    box-shadow: 0 2px 16px rgba(15, 23, 42, 0.12);
  }
  @page {
    size: A4 portrait;
    margin: 12mm;
  }
  @media print {
    body {
      display: block;
      padding: 0;
      background: #fff;
    }
    .page {
      width: 186mm;
      max-width: 186mm;
      margin: 0 auto;
      padding: 0;
      box-shadow: none;
    }
    .no-print { display: none !important; }
    .section { break-inside: avoid; }
    .sig-block { break-inside: avoid; page-break-inside: avoid; }
  }
  .top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding-bottom: 10px;
    border-bottom: 2px solid #1e3a5f;
    margin-bottom: 12px;
  }
  .brand { display: flex; gap: 12px; align-items: center; flex: 1; min-width: 0; }
  .logo { max-height: 48px; max-width: 120px; object-fit: contain; }
  .brand h1 { margin: 0; font-size: 15pt; font-weight: 700; color: #1e3a5f; }
  .brand .sub { font-size: 9pt; color: #444; margin-top: 2px; }
  .meta { text-align: right; font-size: 9pt; color: #555; flex-shrink: 0; }
  .meta .os-num {
    font-size: 18pt;
    font-weight: 800;
    color: #1e3a5f;
    line-height: 1.1;
    margin-bottom: 4px;
  }
  .doc-title {
    text-align: center;
    font-size: 13pt;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    margin: 0 0 14px;
    color: #333;
  }
  .section {
    margin-bottom: 12px;
    border: 1px solid #c5d0dc;
    border-radius: 4px;
    overflow: hidden;
  }
  .section-h {
    background: #1e3a5f;
    color: #fff;
    font-size: 9pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    padding: 5px 10px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0;
    background: #fff;
  }
  .grid.cols-2 { grid-template-columns: repeat(2, 1fr); }
  .field {
    padding: 6px 10px;
    border-bottom: 1px solid #e8ecf0;
    border-right: 1px solid #e8ecf0;
    min-height: 36px;
  }
  .grid:not(.cols-2) .field:nth-child(3n) { border-right: none; }
  .grid.cols-2 .field:nth-child(2n) { border-right: none; }
  .field.span-2 { grid-column: span 2; }
  .field.span-3 { grid-column: 1 / -1; }
  .lbl {
    display: block;
    font-size: 7.5pt;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #64748b;
    margin-bottom: 2px;
  }
  .val { font-size: 10pt; font-weight: 600; color: #111; word-break: break-word; }
  .val.mono { font-family: ui-monospace, monospace; font-size: 9pt; font-weight: 500; }
  .text-block {
    padding: 8px 10px;
    min-height: 48px;
    white-space: pre-wrap;
    font-size: 10pt;
  }
  .notes-area {
    padding: 6px 12px 10px;
  }
  .notes-line {
    min-height: 24px;
    line-height: 24px;
    border-bottom: 1px solid #94a3b8;
    font-size: 10pt;
    color: #111;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .notes-line:last-child {
    margin-bottom: 2px;
  }
  .checks {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 12px;
    padding: 8px 10px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 9.5pt;
    cursor: default;
  }
  .box {
    width: 14px;
    height: 14px;
    border: 1.5px solid #334155;
    border-radius: 2px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: bold;
    flex-shrink: 0;
  }
  table.equip {
    width: 100%;
    border-collapse: collapse;
    font-size: 9.5pt;
  }
  table.equip th {
    background: #f1f5f9;
    text-align: left;
    padding: 5px 8px;
    font-size: 8pt;
    text-transform: uppercase;
    color: #475569;
    border-bottom: 1px solid #c5d0dc;
  }
  table.equip td {
    padding: 5px 8px;
    border-bottom: 1px solid #e8ecf0;
  }
  table.equip td.c { width: 56px; text-align: center; }
  table.equip .empty { color: #94a3b8; font-style: italic; text-align: center; }
  .sig-block {
    margin-top: 20px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 32px;
    padding-top: 8px;
  }
  .sig-line {
    border-top: 1px solid #333;
    padding-top: 6px;
    text-align: center;
    font-size: 9pt;
    color: #444;
  }
  .sig-line strong { display: block; font-size: 10pt; color: #111; margin-bottom: 2px; }
  .footnote {
    margin-top: 14px;
    font-size: 8pt;
    color: #94a3b8;
    text-align: center;
  }
</style>
</head>
<body style="margin:0;padding:16px 0;width:100%;min-height:100vh;display:flex;justify-content:center;align-items:flex-start;background:#e2e8f0;">
<!-- provix-os-print v3 centralizado -->
<div class="page" style="width:190mm;max-width:calc(100vw - 24px);margin:0 auto;padding:12mm 14mm;background:#fff;flex:0 0 auto;box-shadow:0 2px 16px rgba(15,23,42,.12);">
  <header class="top">
    <div class="brand">
      ${logo}
      <div>
        <h1>${providerDisplay}</h1>
        <div class="sub">
          CNPJ: ${esc(data.provider_cnpj) || '—'}<br/>
          ${data.provider_phone ? `Tel: ${esc(data.provider_phone)}` : ''}${data.provider_whatsapp ? ` · WhatsApp: ${esc(data.provider_whatsapp)}` : ''}<br/>
          ${data.provider_email ? esc(data.provider_email) : ''}
        </div>
      </div>
    </div>
    <div class="meta">
      <div class="os-num">OS ${esc(data.number)}</div>
      <div>Impressão: ${new Date().toLocaleString('pt-BR')}</div>
      <div>Protocolo: ${esc(data.occurrence_number) || '—'}</div>
    </div>
  </header>

  <p class="doc-title">Ordem Técnica de Serviço</p>

  <section class="section">
    <div class="section-h">Dados da ordem</div>
    <div class="grid">
      ${field('Motivo', data.reason)}
      ${field('Status', data.status === 'closed' ? 'Encerrada' : data.status === 'in_progress' ? 'Em andamento' : 'Aberta')}
      ${field('Abertura', fmtDateTime(data.created_at))}
      ${field('Técnico', data.technician_name)}
      ${field('Agendamento', fmtDateTime(data.scheduled_at))}
      ${field('Veículo / KM', [data.vehicle, data.vehicle_km].filter(Boolean).join(' · ') || '—')}
      ${field('Entrada', fmtTime(data.entry_time))}
      ${field('Saída', fmtTime(data.exit_time))}
      <div class="field"><span class="lbl">Ocorrência aberta em</span><span class="val">${fmtDateTime(data.occurrence_opened_at)}</span></div>
    </div>
  </section>

  <section class="section">
    <div class="section-h">Cliente e local</div>
    <div class="grid cols-2">
      ${field('Cliente', data.client_name)}
      ${field('CPF / CNPJ', data.cpf_cnpj)}
      <div class="field span-2"><span class="lbl">${installLabel}</span><span class="val">${address ? esc(address) : '—'}${cityLine && resolvedInstall.source !== 'legacy' ? ` — ${esc(cityLine)}` : ''}</span></div>
      ${field('Contato', contact)}
      <div class="field"><span class="lbl">Contrato</span><span class="val mono" title="${esc(data.contract_id)}">${shortContractId(data.contract_id)}</span></div>
      ${field('Ponto de referência', data.reference_point)}
    </div>
  </section>

  <section class="section">
    <div class="section-h">Dados técnicos</div>
    <div class="grid">
      ${field('Plano', data.plan_name)}
      ${field('Download', data.download_speed != null ? `${data.download_speed} Mbps` : '—')}
      ${field('Upload', data.upload_speed != null ? `${data.upload_speed} Mbps` : '—')}
      ${field('Login PPPoE', data.pppoe_username)}
      ${field('Senha PPPoE', data.pppoe_password)}
      ${field('NAS', data.nas_name ? `${data.nas_name}${data.nas_host ? ` (${data.nas_host})` : ''}` : '—')}
    </div>
  </section>

  <section class="section">
    <div class="section-h">Reclamação / serviços a executar</div>
    <div class="text-block">${esc(data.complaint || data.occurrence_description) || '—'}</div>
  </section>

  <section class="section">
    <div class="section-h">Serviços executados</div>
    <div class="checks">${servicesHtml}</div>
  </section>

  <section class="section">
    <div class="section-h">Observação do técnico</div>
    ${notesLines(data.tech_observation)}
  </section>

  <section class="section">
    <div class="section-h">Equipamentos / materiais</div>
    <table class="equip">
      <thead><tr><th>#</th><th>Item</th><th>Qtd</th><th>Un.</th></tr></thead>
      <tbody>${equipRows}</tbody>
    </table>
  </section>

  <section class="section">
    <div class="section-h">Observação do cliente</div>
    ${notesLines(data.client_observation)}
  </section>

  <div class="sig-block">
    <div class="sig-line">
      <strong>${esc(data.client_name) || 'Cliente'}</strong>
      Assinatura do cliente
    </div>
    <div class="sig-line">
      <strong>${esc(data.technician_name) || 'Técnico responsável'}</strong>
      Assinatura do técnico
    </div>
  </div>

  <p class="footnote">Documento gerado pelo Provix · OS ${esc(data.number)}</p>
</div>

  <script>window.onload = () => { window.print(); }</script>
</body>
</html>`;

  const w = window.open('', '_blank');
  if (!w) {
    alert('Permita pop-ups para imprimir a OS');
    return;
  }
  w.document.write(html);
  w.document.close();
}

export const DEFAULT_SERVICES_DONE: Record<string, boolean> = {
  instalacao: false,
  mudanca_endereco: false,
  troca: false,
  refeito_conector: false,
  fonte_queimada: false,
  mal_contato_fonte: false,
  problema_so: false,
  configurar_roteador: false,
  conectar_torre: false,
  problema_navegador: false,
  problema_rede: false,
  outros: false,
};
