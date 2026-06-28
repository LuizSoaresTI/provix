/**
 * Resolve gateway de cobranca MK-Auth (sis_boleto + sis_lanc) -> Provix.
 * Nao expoe valores de tokens/segredos — apenas presenca e mapeamento.
 */

const SENSITIVE_COLUMNS = /password|secret|token|hash|cert|private|senha|chave/i;

function isFilled(value) {
  if (value == null) return false;
  const s = String(value).trim();
  return s !== '' && s !== '0' && s !== 'NULL' && s.toLowerCase() !== 'null';
}

function normalizeMkGatewayCode(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\.php$/i, '');
}

/**
 * Mapeia uma linha de sis_boleto para gateway Provix (efi|asaas|sicoob|internal|null).
 */
function resolveGatewayFromBoletoRow(row) {
  if (!row) return null;

  const delconta = String(row.delconta ?? 'n').trim().toLowerCase();
  if (delconta === 's') return null;

  const gatewayCode = normalizeMkGatewayCode(row.gateway);
  const banco = normalizeMkGatewayCode(row.banco);
  const utilizar = String(row.utilizar ?? '').trim().toLowerCase();

  if (
    isFilled(row.cliente_id_gnet) ||
    isFilled(row.cliente_secret_gnet) ||
    isFilled(row.id_conta_gnet) ||
    isFilled(row.token_gnet)
  ) {
    return 'efi';
  }

  if (gatewayCode === 'gnet' || banco === 'gnet' || banco.includes('gnet') || utilizar === 'fortunus' || utilizar === 'apiboleto') {
    return 'efi';
  }

  if (isFilled(row.galax_id) || isFilled(row.galax_hash)) {
    return null;
  }

  if (isFilled(row.iugu_token)) {
    return null;
  }

  if (isFilled(row.token_pagseguro) || isFilled(row.pagseguro)) {
    return null;
  }

  if (isFilled(row.token_juno) || isFilled(row.token_sjuno)) {
    return null;
  }

  const codbanco = String(row.codbanco ?? '').trim();
  if (codbanco === '756' || banco.includes('sicoob')) {
    return 'sicoob';
  }

  return null;
}

function buildBoletoIndex(sisBoletoRows) {
  const byId = new Map();
  for (const row of sisBoletoRows || []) {
    const id = row.id != null ? String(row.id) : null;
    if (id) byId.set(id, row);
  }
  return byId;
}

function countNumcontaUsage(sisLancRows) {
  const counts = new Map();
  for (const row of sisLancRows || []) {
    if (!isFilled(row.numconta)) continue;
    const key = String(row.numconta);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

/**
 * Resolve gateway dominante do provedor a partir de sis_boleto + uso em sis_lanc (numconta).
 */
function resolveProviderGateway(sisBoletoRows, sisLancRows) {
  const boletoById = buildBoletoIndex(sisBoletoRows);
  const numcontaCounts = countNumcontaUsage(sisLancRows);

  const rankedAccounts = [...numcontaCounts.entries()].sort((a, b) => b[1] - a[1]);
  const gatewayVotes = new Map();
  let dominantAccountId = null;
  let dominantGateway = null;

  for (const [accountId, count] of rankedAccounts) {
    const row = boletoById.get(accountId);
    const gw = resolveGatewayFromBoletoRow(row);
    if (!gw) continue;
    gatewayVotes.set(gw, (gatewayVotes.get(gw) || 0) + count);
    if (!dominantAccountId) {
      dominantAccountId = accountId;
      dominantGateway = gw;
    }
  }

  if (!gatewayVotes.size) {
    for (const row of sisBoletoRows || []) {
      const gw = resolveGatewayFromBoletoRow(row);
      if (gw) {
        return {
          gateway: gw,
          source: 'sis_boleto_fallback',
          dominant_account_id: row.id != null ? String(row.id) : null,
          sis_boleto_rows: (sisBoletoRows || []).length,
          accounts_ranked: rankedAccounts.slice(0, 5).map(([id, c]) => ({ id, count: c })),
        };
      }
    }

    return {
      gateway: null,
      source: 'unresolved',
      dominant_account_id: null,
      sis_boleto_rows: (sisBoletoRows || []).length,
      accounts_ranked: rankedAccounts.slice(0, 5).map(([id, c]) => ({ id, count: c })),
    };
  }

  const sortedVotes = [...gatewayVotes.entries()].sort((a, b) => b[1] - a[1]);
  const winner = sortedVotes[0][0];

  return {
    gateway: winner,
    source: rankedAccounts.length ? 'sis_boleto_numconta' : 'sis_boleto',
    dominant_account_id: dominantAccountId,
    dominant_gateway: dominantGateway,
    sis_boleto_rows: (sisBoletoRows || []).length,
    accounts_ranked: rankedAccounts.slice(0, 5).map(([id, c]) => ({ id, count: c })),
    gateway_votes: Object.fromEntries(sortedVotes),
  };
}

/**
 * Gateway por lancamento (sis_lanc): numconta -> sis_boleto, fallback por chave_*.
 */
function resolveInvoiceGateway(lancRow, boletoById, providerGateway) {
  if (isFilled(lancRow.numconta)) {
    const account = boletoById.get(String(lancRow.numconta));
    const gw = resolveGatewayFromBoletoRow(account);
    if (gw) return gw;
  }

  if (isFilled(lancRow.chave_gnet) || isFilled(lancRow.chave_gnet2)) return 'efi';
  if (isFilled(lancRow.chave_galaxpay)) return null;
  if (isFilled(lancRow.chave_iugu)) return null;
  if (isFilled(lancRow.chave_juno)) return null;

  return providerGateway || null;
}

/**
 * ID de cobranca para reconciliacao webhook/API (nao confundir com codigo de barras).
 */
function resolveGatewayChargeId(lancRow) {
  const candidates = [
    lancRow.chave_gnet,
    lancRow.chave_gnet2,
    lancRow.chave_galaxpay,
    lancRow.chave_iugu,
    lancRow.chave_juno,
    lancRow.gwt_numero,
    lancRow.nossonum,
  ];

  for (const value of candidates) {
    if (isFilled(value)) return String(value).trim();
  }

  return null;
}

/**
 * Resumo seguro de sis_boleto para previa (sem valores sensiveis).
 */
function summarizeSisBoleto(sisBoletoRows) {
  const rows = [];
  for (const row of sisBoletoRows || []) {
    const presence = {};
    for (const [key, value] of Object.entries(row)) {
      if (SENSITIVE_COLUMNS.test(key)) {
        presence[key] = isFilled(value) ? 'PREENCHIDO' : 'vazio';
      }
    }

    rows.push({
      id: row.id,
      utilizar: row.utilizar ?? null,
      banco: row.banco ?? null,
      gateway_mk: row.gateway ?? null,
      nome: row.nome ?? null,
      delconta: row.delconta ?? null,
      provix_gateway: resolveGatewayFromBoletoRow(row),
      sensitive_fields: presence,
    });
  }

  return rows;
}

module.exports = {
  isFilled,
  resolveGatewayFromBoletoRow,
  resolveProviderGateway,
  resolveInvoiceGateway,
  resolveGatewayChargeId,
  summarizeSisBoleto,
  buildBoletoIndex,
};
