/**
 * Mapeamento MK-Auth -> Provix (funcoes puras).
 */

const {
  resolveProviderGateway,
  resolveInvoiceGateway,
  resolveGatewayChargeId,
  summarizeSisBoleto,
  buildBoletoIndex,
} = require('./gateway-resolver');

const SUSPICIOUS_PLAN_PATTERNS = [/ALUGUEL/i, /CASA/i, /IPTU/i, /TAXA/i, /MULTA/i];
const NOTES_PREFIX = 'Importado MK-Auth';

function parseDecimal(value) {
  if (value == null || value === '') return null;
  let s = String(value).trim();
  if (!s) return null;
  s = s.replace(/R\$\s?/gi, '').replace(/\s/g, '');
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isNaN(n) ? null : Math.round(n * 100) / 100;
}

function parseMkDate(value) {
  if (!value) return null;
  const s = String(value).trim();
  if (!s || s === '0000-00-00' || s === '0000-00-00 00:00:00') return null;

  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;

  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const d = new Date(s.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function parseDueDay(value) {
  if (value == null || value === '') return 10;
  const n = parseInt(String(value).replace(/\D/g, ''), 10);
  if (Number.isNaN(n) || n < 1 || n > 31) return 10;
  return n;
}

function kbpsToMbps(kbps) {
  const n = parseDecimal(kbps);
  if (n == null || n <= 0) return 0;
  return Math.max(1, Math.round(n / 1000));
}

function isSuspiciousPlan(planRow) {
  const nome = String(planRow.nome ?? planRow.name ?? '').trim();
  const veldown = parseDecimal(planRow.veldown ?? planRow.velDown);
  const velup = parseDecimal(planRow.velup ?? planRow.velUp);
  const valor = parseDecimal(planRow.valor ?? planRow.price);

  if (!nome) return { suspicious: true, reason: 'Nome do plano vazio' };

  for (const pat of SUSPICIOUS_PLAN_PATTERNS) {
    if (pat.test(nome)) {
      return { suspicious: true, reason: `Nome sugere item nao-internet: ${nome}` };
    }
  }

  if ((veldown == null || veldown <= 0) && (velup == null || velup <= 0)) {
    return { suspicious: true, reason: `Velocidade zero ou ausente: ${nome}` };
  }

  if (valor == null || valor < 0) {
    return { suspicious: true, reason: `Valor invalido: ${nome}` };
  }

  return { suspicious: false, reason: null };
}

function mapNasAndPops(nasRows) {
  const pops = [];
  const nasList = [];
  const nasByIp = new Map();
  const nasByShortname = new Map();

  for (const row of nasRows) {
    const nasname = String(row.nasname ?? row.nasName ?? '').trim();
    const shortname = String(row.shortname ?? row.shortName ?? nasname).trim() || nasname;
    const description = String(row.description ?? row.descricao ?? shortname).trim() || shortname;
    const endereco = row.endereco ?? row.address ?? null;
    const cidade = row.cidade ?? row.city ?? null;
    const coords = row.coordenadas ?? row.coords ?? null;

    let lat = null;
    let lng = null;
    if (coords) {
      const parts = String(coords).split(/[,;]/).map((p) => p.trim());
      if (parts.length >= 2) {
        lat = parseDecimal(parts[0]);
        lng = parseDecimal(parts[1]);
      }
    }

    const pop = {
      mk_id: row.id ?? null,
      name: description || shortname,
      description: description !== shortname ? shortname : null,
      address: endereco ? String(endereco) : null,
      city: cidade ? String(cidade) : null,
      lat,
      lng,
      is_active: 1,
      emite_nfcom: 0,
    };

    const nas = {
      mk_id: row.id ?? null,
      pop_key: nasname || shortname,
      name: shortname,
      type: 'mikrotik_api',
      host: nasname,
      port: 8728,
      notes: `Importado MK-Auth (id=${row.id ?? '?'})`,
    };

    pops.push(pop);
    nasList.push(nas);

    if (nasname) nasByIp.set(nasname, nas);
    if (shortname) nasByShortname.set(shortname, nas);
  }

  return { pops, nasList, nasByIp, nasByShortname };
}

function mapServicePlans(sisPlanoRows) {
  const plans = [];
  const planByName = new Map();
  const reviewPlans = [];

  for (const row of sisPlanoRows) {
    const nome = String(row.nome ?? row.name ?? '').trim();
    if (!nome) continue;

    const check = isSuspiciousPlan(row);
    const mapped = {
      mk_name: nome,
      name: nome,
      download_mbps: kbpsToMbps(row.veldown),
      upload_mbps: kbpsToMbps(row.velup),
      price: parseDecimal(row.valor) ?? 0,
      tipo: row.tipo ?? null,
      review: check.suspicious,
      review_reason: check.reason,
    };

    plans.push(mapped);
    planByName.set(nome.toLowerCase(), mapped);
    if (check.suspicious) {
      reviewPlans.push({ name: nome, reason: check.reason });
    }
  }

  return { plans, planByName, reviewPlans };
}

function mapContractStatus(cliente) {
  const bloqueado = String(cliente.bloqueado ?? '').trim().toLowerCase();
  const cliAtivado = String(cliente.cli_ativado ?? '').trim().toLowerCase();

  if (bloqueado === 'sim' || bloqueado === 's' || bloqueado === '1') return 'suspended';
  if (cliAtivado === 'n' || cliAtivado === 'nao' || cliAtivado === '0') return 'inactive';
  return 'active';
}

function mapContractType(cliente) {
  const comodato = String(cliente.comodato ?? '').trim().toLowerCase();
  if (comodato === 'sim' || comodato === 's') return 'residencial_comodato';
  return 'residencial';
}

function resolveNasForLogin(login, radacctSessions, nasByIp) {
  const session = radacctSessions.get(login);
  if (!session || !session.nasipaddress) {
    return { nas_key: null, needs_review: true, reason: 'Sem sessao radacct' };
  }
  const ip = String(session.nasipaddress).trim();
  const nas = nasByIp.get(ip);
  if (!nas) {
    return { nas_key: null, needs_review: true, reason: `NAS IP ${ip} nao encontrado em nas.sql` };
  }
  return { nas_key: nas.pop_key, needs_review: false, reason: null };
}

function mapClientsAndContracts(parsed, mappedNas, mappedPlans) {
  const clients = [];
  const contracts = [];
  const clientsWithoutNas = [];
  const clientsWithoutPlan = [];
  const loginIndex = new Map();

  for (const row of parsed.sis_cliente) {
    const login = String(row.login ?? '').trim();
    const nome = String(row.nome ?? row.name ?? '').trim();
    if (!login || !nome) continue;

    const planName = String(row.plano ?? '').trim();
    const plan = planName ? mappedPlans.planByName.get(planName.toLowerCase()) : null;

    if (!plan) {
      clientsWithoutPlan.push({ login, plano: planName || '(vazio)' });
      continue;
    }

    if (plan.review) {
      clientsWithoutPlan.push({ login, plano: planName, reason: 'plano_em_revisao' });
      continue;
    }

    const nasResolved = resolveNasForLogin(login, parsed.radacct, mappedNas.nasByIp);
    if (nasResolved.needs_review) {
      clientsWithoutNas.push({ login, reason: nasResolved.reason });
    }

    const password = parsed.radcheck.passwords.get(login) ?? row.senha ?? null;
    const phone = row.fone || row.celular || null;

    const client = {
      mk_login: login,
      name: nome,
      cpf_cnpj: row.cpf_cnpj ? String(row.cpf_cnpj) : null,
      email: row.email ? String(row.email) : null,
      phone: phone ? String(phone) : null,
      whatsapp: row.celular ? String(row.celular) : null,
      address_street: row.endereco ? String(row.endereco) : null,
      address_neighborhood: row.bairro ? String(row.bairro) : null,
      address_city: row.cidade ? String(row.cidade) : null,
      address_zip: row.cep ? String(row.cep) : null,
      status: 'active',
      notes: `${NOTES_PREFIX} login=${login}`,
    };

    const contract = {
      mk_login: login,
      plan_name: planName,
      price: plan.price,
      payment_method: 'boleto',
      payment_type: 'boleto',
      due_day: parseDueDay(row.venc),
      start_date: parseMkDate(row.cadastro) || parseMkDate(row.data_cadastro) || new Date().toISOString().slice(0, 10),
      pppoe_username: login,
      pppoe_password: password != null ? String(password) : null,
      mac_address: row.mac ? String(row.mac) : null,
      status: mapContractStatus(row),
      type: mapContractType(row),
      nas_key: nasResolved.nas_key,
      pop_key: nasResolved.nas_key,
      needs_nas_review: nasResolved.needs_review,
    };

    clients.push(client);
    contracts.push(contract);
    loginIndex.set(login, { client, contract });
  }

  return {
    clients,
    contracts,
    clientsWithoutNas,
    clientsWithoutPlan,
    loginIndex,
  };
}

function referenceMonthFromDate(dueDate) {
  if (!dueDate) return null;
  return String(dueDate).slice(0, 7);
}

function mapInvoiceStatus(lanc) {
  const deltitulo = String(lanc.deltitulo ?? '0').trim();
  if (deltitulo === '1' || deltitulo.toLowerCase() === 'sim') return 'cancelled';

  const datapag = parseMkDate(lanc.datapag);
  if (datapag) return 'paid';

  const statusRaw = String(lanc.status ?? '').trim().toLowerCase();
  const dueDate = parseMkDate(lanc.datavenc);
  const today = new Date().toISOString().slice(0, 10);

  if (statusRaw === 'pago' || statusRaw === 'paid') return 'paid';

  if (dueDate && dueDate < today) return 'overdue';
  return 'pending';
}

function mapInvoices(sisLancRows, loginIndex, gatewayContext = {}) {
  const invoices = [];
  const skipped = [];
  const byStatus = { pending: 0, overdue: 0, paid: 0, cancelled: 0 };
  const byGateway = {};
  let invoicesWithoutGateway = 0;

  const boletoById = gatewayContext.boletoById || new Map();
  const providerGateway = gatewayContext.providerGateway ?? null;

  for (const row of sisLancRows) {
    const login = String(row.login ?? '').trim();
    if (!login) {
      skipped.push({ reason: 'login_vazio' });
      continue;
    }

    const linked = loginIndex.get(login);
    if (!linked) {
      skipped.push({ login, reason: 'cliente_nao_mapeado' });
      continue;
    }

    const amount = parseDecimal(row.valor);
    if (amount == null) {
      skipped.push({ login, reason: 'valor_invalido' });
      continue;
    }

    const dueDate = parseMkDate(row.datavenc);
    if (!dueDate) {
      skipped.push({ login, reason: 'datavenc_invalida' });
      continue;
    }

    const status = mapInvoiceStatus(row);
    byStatus[status] = (byStatus[status] || 0) + 1;

    const gateway = resolveInvoiceGateway(row, boletoById, providerGateway);
    if (gateway) {
      byGateway[gateway] = (byGateway[gateway] || 0) + 1;
    } else {
      invoicesWithoutGateway++;
    }

    const fine = parseDecimal(row.valormulta) ?? 0;
    const interest = parseDecimal(row.valormora) ?? 0;
    const discount = parseDecimal(row.valordesc) ?? 0;
    const valorpag = parseDecimal(row.valorpag);
    const total = status === 'paid' && valorpag != null ? valorpag : amount;

    invoices.push({
      mk_login: login,
      reference_month: referenceMonthFromDate(dueDate),
      amount,
      discount,
      fine,
      interest,
      total,
      status,
      due_date: dueDate,
      paid_at: status === 'paid' ? parseMkDate(row.datapag) : null,
      payment_method: 'boleto',
      gateway,
      gateway_charge_id: resolveGatewayChargeId(row),
      boleto_barcode: row.codigo_barras ? String(row.codigo_barras).replace(/\D/g, '') || null : null,
      boleto_linha: row.linhadig ? String(row.linhadig) : null,
      notes: `${NOTES_PREFIX} tipocob=${row.tipocob ?? ''}`,
    });
  }

  return { invoices, skipped, byStatus, byGateway, invoicesWithoutGateway };
}

function buildPreviewModel(parsed) {
  const mappedNas = mapNasAndPops(parsed.nas);
  const mappedPlans = mapServicePlans(parsed.sis_plano);
  const mappedClients = mapClientsAndContracts(parsed, mappedNas, mappedPlans);

  const providerGatewayInfo = resolveProviderGateway(parsed.sis_boleto || [], parsed.sis_lanc || []);
  const boletoById = buildBoletoIndex(parsed.sis_boleto || []);
  const mappedInvoices = mapInvoices(parsed.sis_lanc || [], mappedClients.loginIndex, {
    boletoById,
    providerGateway: providerGatewayInfo.gateway,
  });

  return {
    generated_at: new Date().toISOString(),
    counts: {
      nas_source: parsed.nas.length,
      pops_mapped: mappedNas.pops.length,
      nas_mapped: mappedNas.nasList.length,
      plans_total: mappedPlans.plans.length,
      plans_for_review: mappedPlans.reviewPlans.length,
      plans_importable: mappedPlans.plans.filter((p) => !p.review).length,
      clients_mapped: mappedClients.clients.length,
      contracts_mapped: mappedClients.contracts.length,
      invoices_mapped: mappedInvoices.invoices.length,
      invoices_skipped: mappedInvoices.skipped.length,
      invoices_without_gateway: mappedInvoices.invoicesWithoutGateway,
      sis_boleto_rows: (parsed.sis_boleto || []).length,
    },
    provider_gateway: {
      resolved: providerGatewayInfo.gateway,
      source: providerGatewayInfo.source,
      dominant_account_id: providerGatewayInfo.dominant_account_id ?? null,
      accounts_ranked: providerGatewayInfo.accounts_ranked ?? [],
      gateway_votes: providerGatewayInfo.gateway_votes ?? null,
    },
    sis_boleto_summary: summarizeSisBoleto(parsed.sis_boleto || []),
    plans_for_review: mappedPlans.reviewPlans,
    clients_without_nas: mappedClients.clientsWithoutNas,
    clients_without_plan: mappedClients.clientsWithoutPlan,
    invoices_by_status: mappedInvoices.byStatus,
    invoices_by_gateway: mappedInvoices.byGateway,
    parse_errors: parsed.parseErrors || [],
    data: {
      pops: mappedNas.pops,
      nas: mappedNas.nasList,
      plans: mappedPlans.plans,
      clients: mappedClients.clients,
      contracts: mappedClients.contracts,
      invoices: mappedInvoices.invoices,
    },
    indexes: {
      nasByIp: Object.fromEntries(mappedNas.nasByIp),
      planByName: Object.fromEntries(mappedPlans.planByName),
    },
  };
}

module.exports = {
  parseDecimal,
  parseMkDate,
  parseDueDay,
  isSuspiciousPlan,
  mapNasAndPops,
  mapServicePlans,
  mapClientsAndContracts,
  mapInvoices,
  buildPreviewModel,
  NOTES_PREFIX,
};
