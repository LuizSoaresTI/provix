'use client';

import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileSpreadsheet, FileText, Loader2, Printer, Search } from 'lucide-react';
import PlanSearchSelect from '@/components/service-plans/PlanSearchSelect';
import { useAuth } from '@/hooks/useAuth';
import {
  ConsultaClientRow,
  ConsultaNasOption,
  ConsultaOltPorta,
  ConsultaParams,
  ConsultaResult,
  downloadConsultaPdf,
  listConsultaNas,
  listConsultaOltPortas,
  searchConsulta,
} from '@/lib/consulta-api';
import { PERSON_TYPE_OPTIONS } from '@/lib/client-dici';
import { GATEWAY_TYPE_LABELS, listGatewayAccounts, type GatewayAccountListItem } from '@/lib/gateway-accounts';
import { getPops, getServicePlans } from '@/lib/isp-api';
import { getOlts } from '@/lib/olt-api';
import { exportToExcel } from '@/lib/report-export';
import { hasModulePermission } from '@/lib/permissions';

type NamedOption = { id: number; name: string };

type Filters = {
  name: string;
  cpfCnpj: string;
  personType: string;
  contact: string;
  address: string;
  neighborhood: string;
  city: string;
  complement: string;
  connection: string;
  statuses: string[];
  serviceType: string;
  planId: string;
  popId: string;
  nasId: string;
  oltId: string;
  oltSlot: string;
  oltPon: string;
  paymentAccountId: string;
  contractType: string;
  unified: string;
  createdFrom: string;
  createdTo: string;
};

const EMPTY_FILTERS: Filters = {
  name: '',
  cpfCnpj: '',
  personType: '',
  contact: '',
  address: '',
  neighborhood: '',
  city: '',
  complement: '',
  connection: '',
  statuses: [],
  serviceType: '',
  planId: '',
  popId: '',
  nasId: '',
  oltId: '',
  oltSlot: '',
  oltPon: '',
  paymentAccountId: '',
  contractType: '',
  unified: '',
  createdFrom: '',
  createdTo: '',
};

const STATUS_OPTIONS = [
  { value: 'inactive', label: 'Inativo' },
  { value: 'active', label: 'Ativo' },
  { value: 'suspended', label: 'Suspenso' },
  { value: 'cancelled', label: 'Cancelado' },
];

const fieldClass =
  'w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]';

export default function ConsultaPage() {
  const router = useRouter();
  const { permissions, loading: authLoading } = useAuth();
  const canView = hasModulePermission(permissions, 'clients', 'view');
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [plans, setPlans] = useState<Array<{ id: number; name: string; price?: number; download_mbps?: number; upload_mbps?: number }>>([]);
  const [pops, setPops] = useState<NamedOption[]>([]);
  const [nasList, setNasList] = useState<ConsultaNasOption[]>([]);
  const [olts, setOlts] = useState<NamedOption[]>([]);
  const [portas, setPortas] = useState<ConsultaOltPorta[]>([]);
  const [accounts, setAccounts] = useState<GatewayAccountListItem[]>([]);
  const [result, setResult] = useState<ConsultaResult | null>(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getServicePlans({ includeInactive: true })
      .then((response) => setPlans(Array.isArray(response.data) ? response.data : []))
      .catch(() => setPlans([]));
    getPops()
      .then((response) => setPops(Array.isArray(response.data) ? response.data : []))
      .catch(() => setPops([]));
    listConsultaNas()
      .then((response) => setNasList(Array.isArray(response.data) ? response.data : []))
      .catch(() => setNasList([]));
    getOlts()
      .then((response) => setOlts(Array.isArray(response.data) ? response.data : []))
      .catch(() => setOlts([]));
    listGatewayAccounts()
      .then((response) => setAccounts(Array.isArray(response.data) ? response.data : []))
      .catch(() => setAccounts([]));
  }, []);

  useEffect(() => {
    if (!filters.oltId) {
      setPortas([]);
      return;
    }
    listConsultaOltPortas(filters.oltId)
      .then((response) => setPortas(Array.isArray(response.data) ? response.data : []))
      .catch(() => setPortas([]));
  }, [filters.oltId]);

  const nasOptions = useMemo(() => {
    if (!filters.popId) return nasList;
    const popId = Number(filters.popId);
    return nasList.filter((nas) => nas.pop_ids.includes(popId));
  }, [filters.popId, nasList]);

  const slots = useMemo(
    () => Array.from(new Set(portas.map((porta) => porta.slot))).sort((a, b) => a - b),
    [portas],
  );

  const pons = useMemo(() => {
    const source = filters.oltSlot === '' ? portas : portas.filter((porta) => String(porta.slot) === filters.oltSlot);
    return Array.from(new Set(source.map((porta) => porta.pon))).sort((a, b) => a - b);
  }, [filters.oltSlot, portas]);

  const set = (key: keyof Filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const toggleStatus = (value: string) => {
    setFilters((current) => ({
      ...current,
      statuses: current.statuses.includes(value)
        ? current.statuses.filter((item) => item !== value)
        : [...current.statuses, value],
    }));
  };

  const params = useMemo(() => buildParams(filters), [filters]);
  const ready = Object.keys(params).length > 0;

  const search = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!ready) {
      setError('Preencha pelo menos um filtro.');
      setResult(null);
      setSearched(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await searchConsulta(params);
      setResult(response.data);
      setSearched(true);
    } catch (err) {
      setResult(null);
      setSearched(true);
      setError(errorMessage(err, 'Erro ao consultar'));
    } finally {
      setLoading(false);
    }
  };

  const exportPdf = async () => {
    if (!ready) return;
    setExporting(true);
    setError('');
    try {
      await downloadConsultaPdf(params);
    } catch (err) {
      setError(await blobErrorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const exportExcel = async () => {
    if (!result?.rows.length) return;
    await exportToExcel(result.rows.map(excelRow), 'consulta-clientes');
  };

  if (authLoading || !canView) return null;

  return (
    <div>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .consulta-print, .consulta-print * { visibility: visible; }
          .consulta-print { position: absolute; left: 0; top: 0; width: 100%; }
          @page { size: landscape; margin: 8mm; }
        }
      `}</style>

      <div className="no-print mb-6">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>Consulta</h1>
        <p className="mt-1 text-sm provix-label">
          Preencha so o que quiser. A busca junta os filtros. Sem filtro, nada e listado.
        </p>
      </div>

      <form onSubmit={search} className="no-print mb-6 space-y-6">
        <section className="rounded-xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--card)' }}>
          <h2 className="mb-4 text-sm font-semibold" style={{ color: 'var(--primary)' }}>Consulta por cliente</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Field label="Nome completo">
              <input value={filters.name} onChange={(event) => set('name', event.target.value)} className={fieldClass} style={inputStyle} />
              <p className="mt-1 text-xs provix-label">MARIA encontra MARIA SILVA DOS SANTOS. SILVA nao encontra.</p>
            </Field>
            <Field label="CPF/CNPJ">
              <input value={filters.cpfCnpj} onChange={(event) => set('cpfCnpj', event.target.value)} className={fieldClass} style={inputStyle} />
            </Field>
            <Field label="Tipo de pessoa">
              <select value={filters.personType} onChange={(event) => set('personType', event.target.value)} className={fieldClass} style={inputStyle}>
                <option value="">Selecione...</option>
                {PERSON_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Contato">
              <input value={filters.contact} onChange={(event) => set('contact', event.target.value)} className={fieldClass} style={inputStyle} placeholder="Telefone ou WhatsApp" />
            </Field>
            <Field label="Endereco">
              <input value={filters.address} onChange={(event) => set('address', event.target.value)} className={fieldClass} style={inputStyle} />
            </Field>
            <Field label="Bairro">
              <input value={filters.neighborhood} onChange={(event) => set('neighborhood', event.target.value)} className={fieldClass} style={inputStyle} />
            </Field>
            <Field label="Cidade">
              <input value={filters.city} onChange={(event) => set('city', event.target.value)} className={fieldClass} style={inputStyle} />
            </Field>
            <Field label="Complemento">
              <input value={filters.complement} onChange={(event) => set('complement', event.target.value)} className={fieldClass} style={inputStyle} />
            </Field>
          </div>
        </section>

        <section className="rounded-xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--card)' }}>
          <h2 className="mb-4 text-sm font-semibold" style={{ color: 'var(--primary)' }}>Consultar por servico</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Field label="Status conexao">
              <select value={filters.connection} onChange={(event) => set('connection', event.target.value)} className={fieldClass} style={inputStyle}>
                <option value="">Selecione...</option>
                <option value="offline">Offline</option>
                <option value="online">Online</option>
                <option value="online_ipv6">Online com IPv6</option>
              </select>
            </Field>
            <Field label="Status">
              <div className="flex flex-wrap gap-2 pt-1">
                {STATUS_OPTIONS.map((option) => (
                  <label key={option.value} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={filters.statuses.includes(option.value)}
                      onChange={() => toggleStatus(option.value)}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </Field>
            <Field label="Tipo de servico">
              <select value={filters.serviceType} onChange={(event) => set('serviceType', event.target.value)} className={fieldClass} style={inputStyle}>
                <option value="">Selecione...</option>
                <option value="internet">Servico de internet</option>
              </select>
            </Field>
            <Field label="Plano internet">
              <PlanSearchSelect
                plans={plans}
                value={filters.planId}
                onChange={(planId) => set('planId', planId)}
                placeholder="Digite e selecione o plano"
                className={fieldClass}
              />
            </Field>
            <Field label="POP">
              <select
                value={filters.popId}
                onChange={(event) => {
                  const popId = event.target.value;
                  setFilters((current) => {
                    const nextNas = nasList.filter((nas) => !popId || nas.pop_ids.includes(Number(popId)));
                    const nasId = nextNas.some((nas) => String(nas.id) === current.nasId) ? current.nasId : '';
                    return { ...current, popId, nasId };
                  });
                }}
                className={fieldClass}
                style={inputStyle}
              >
                <option value="">Selecione...</option>
                {pops.map((pop) => (
                  <option key={pop.id} value={pop.id}>{pop.name}</option>
                ))}
              </select>
            </Field>
            <Field label="NAS">
              <select value={filters.nasId} onChange={(event) => set('nasId', event.target.value)} className={fieldClass} style={inputStyle}>
                <option value="">Selecione...</option>
                {nasOptions.map((nas) => (
                  <option key={nas.id} value={nas.id}>{nas.name}</option>
                ))}
              </select>
            </Field>
            <Field label="OLT">
              <select
                value={filters.oltId}
                onChange={(event) => setFilters((current) => ({ ...current, oltId: event.target.value, oltSlot: '', oltPon: '' }))}
                className={fieldClass}
                style={inputStyle}
              >
                <option value="">Selecione...</option>
                {olts.map((olt) => (
                  <option key={olt.id} value={olt.id}>{olt.name}</option>
                ))}
              </select>
            </Field>
            <Field label="OLT slot">
              <select
                value={filters.oltSlot}
                disabled={!filters.oltId}
                onChange={(event) => {
                  const oltSlot = event.target.value;
                  setFilters((current) => ({
                    ...current,
                    oltSlot,
                    oltPon: portas.some((porta) => String(porta.slot) === oltSlot && String(porta.pon) === current.oltPon) ? current.oltPon : '',
                  }));
                }}
                className={fieldClass}
                style={inputStyle}
              >
                <option value="">{filters.oltId ? 'Selecione...' : 'Selecione a OLT'}</option>
                {slots.map((slot) => (
                  <option key={slot} value={slot}>{slot}</option>
                ))}
              </select>
            </Field>
            <Field label="OLT PON">
              <select
                value={filters.oltPon}
                disabled={!filters.oltId}
                onChange={(event) => set('oltPon', event.target.value)}
                className={fieldClass}
                style={inputStyle}
              >
                <option value="">{filters.oltId ? 'Selecione...' : 'Selecione a OLT'}</option>
                {pons.map((pon) => (
                  <option key={pon} value={pon}>{pon}</option>
                ))}
              </select>
            </Field>
            <Field label="Portador">
              <select value={filters.paymentAccountId} onChange={(event) => set('paymentAccountId', event.target.value)} className={fieldClass} style={inputStyle}>
                <option value="">Selecione...</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>{accountLabel(account)}</option>
                ))}
              </select>
            </Field>
            <Field label="Tipo de contrato">
              <select value={filters.contractType} onChange={(event) => set('contractType', event.target.value)} className={fieldClass} style={inputStyle}>
                <option value="">Selecione...</option>
                <option value="residencial">Residencial</option>
                <option value="residencial_comodato">Residencial + Comodato</option>
                <option value="empresarial">Empresarial</option>
              </select>
            </Field>
            <Field label="Cobranca unificada">
              <select value={filters.unified} onChange={(event) => set('unified', event.target.value)} className={fieldClass} style={inputStyle}>
                <option value="">Selecione...</option>
                <option value="sim">Sim</option>
                <option value="nao">Nao</option>
              </select>
            </Field>
            <Field label="Data cad. contrato (inicial)">
              <input type="date" value={filters.createdFrom} onChange={(event) => set('createdFrom', event.target.value)} className={fieldClass} style={inputStyle} />
              <p className="mt-1 text-xs provix-label">DD/MM/AAAA</p>
            </Field>
            <Field label="Data cad. contrato (final)">
              <input type="date" value={filters.createdTo} onChange={(event) => set('createdTo', event.target.value)} className={fieldClass} style={inputStyle} />
              <p className="mt-1 text-xs provix-label">DD/MM/AAAA</p>
            </Field>
          </div>
        </section>

        {error && <p className="text-sm text-[#DC2626]">{error}</p>}

        <button type="submit" disabled={loading || !ready} className="btn-primary disabled:opacity-50">
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
          Consultar
        </button>
      </form>

      <div className="consulta-print">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm provix-label">
            {searched && result
              ? `${result.total_clients} cliente(s), ${result.total_contracts} contrato(s)`
              : 'Nenhuma consulta realizada'}
          </p>
          <div className="no-print flex flex-wrap gap-2">
            <button type="button" onClick={exportPdf} disabled={!ready || exporting} className="btn-neutral disabled:opacity-50">
              <FileText size={14} /> PDF
            </button>
            <button type="button" onClick={exportExcel} disabled={!result?.rows.length} className="btn-neutral disabled:opacity-50">
              <FileSpreadsheet size={14} /> Excel
            </button>
            <button type="button" onClick={() => window.print()} disabled={!result?.rows.length} className="btn-neutral disabled:opacity-50">
              <Printer size={14} /> Imprimir
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl" style={{ background: 'var(--card)', border: '0.5px solid var(--border)' }}>
          <table className="provix-table min-w-[1400px]">
            <thead>
              <tr>
                {['Contrato', 'Cliente', 'CPF/CNPJ', 'Contato', 'Endereco', 'Cidade', 'Plano', 'Status', 'Conexao', 'POP', 'NAS', 'OLT', 'Slot/PON', 'Portador', 'Cadastro'].map((title) => (
                  <th key={title}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={15} className="p-6 text-center provix-label">Consultando...</td>
                </tr>
              ) : !searched ? (
                <tr>
                  <td colSpan={15} className="p-8 text-center provix-label">Preencha um filtro para consultar.</td>
                </tr>
              ) : !result?.rows.length ? (
                <tr>
                  <td colSpan={15} className="p-8 text-center provix-label">Nenhum cliente encontrado.</td>
                </tr>
              ) : (
                result.rows.map((row) => (
                  <tr key={row.client_id}>
                    <td>
                      <Stack>
                        {row.contracts.map((contract) => (
                          <button
                            key={contract.id}
                            type="button"
                            className="text-left font-medium hover:underline"
                            style={{ color: 'var(--primary)' }}
                            onClick={() => router.push(`/clientes/${row.client_id}/contratos/${contract.id}`)}
                          >
                            {contract.id}
                          </button>
                        ))}
                      </Stack>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="text-left font-medium hover:underline"
                        style={{ color: 'var(--foreground)' }}
                        onClick={() => router.push(`/clientes/${row.client_id}`)}
                      >
                        {row.name}
                      </button>
                    </td>
                    <td className="provix-label">{row.cpf_cnpj}</td>
                    <td className="provix-label">{row.contact}</td>
                    <td className="provix-label">{row.address}</td>
                    <td className="provix-label">{row.city}</td>
                    <td><ContractLines row={row} pick={(contract) => contract.plan_name} /></td>
                    <td><ContractLines row={row} pick={(contract) => contract.status_label} /></td>
                    <td><ContractLines row={row} pick={(contract) => contract.connection_label} /></td>
                    <td><ContractLines row={row} pick={(contract) => contract.pop_name} /></td>
                    <td><ContractLines row={row} pick={(contract) => contract.nas_name} /></td>
                    <td><ContractLines row={row} pick={(contract) => contract.olt_name} /></td>
                    <td><ContractLines row={row} pick={(contract) => contract.slot_pon} /></td>
                    <td><ContractLines row={row} pick={(contract) => contract.portador} /></td>
                    <td><ContractLines row={row} pick={(contract) => contract.created_at} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
    </label>
  );
}

function Stack({ children }: { children: ReactNode[] }) {
  return (
    <div className="space-y-1">
      {children.map((child, index) => (
        <div key={index} className={index > 0 ? 'border-t pt-1' : ''} style={{ borderColor: 'var(--border)' }}>
          {child}
        </div>
      ))}
    </div>
  );
}

function ContractLines({
  row,
  pick,
}: {
  row: ConsultaClientRow;
  pick: (contract: ConsultaClientRow['contracts'][number]) => string;
}) {
  return (
    <Stack>
      {row.contracts.map((contract) => (
        <span key={contract.id} className="provix-label">{pick(contract)}</span>
      ))}
    </Stack>
  );
}

const inputStyle = { background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' };

function buildParams(filters: Filters): ConsultaParams {
  const params: ConsultaParams = {};
  if (filters.name.trim()) params.name = filters.name.trim();
  if (filters.cpfCnpj.trim()) params.cpf_cnpj = filters.cpfCnpj.trim();
  if (filters.personType) params.person_type = filters.personType;
  if (filters.contact.trim()) params.contact = filters.contact.trim();
  if (filters.address.trim()) params.address = filters.address.trim();
  if (filters.neighborhood.trim()) params.neighborhood = filters.neighborhood.trim();
  if (filters.city.trim()) params.city = filters.city.trim();
  if (filters.complement.trim()) params.complement = filters.complement.trim();
  if (filters.connection) params.connection = filters.connection;
  if (filters.statuses.length) params.status = filters.statuses.join(',');
  if (filters.serviceType) params.service_type = filters.serviceType;
  if (filters.planId) params.plan_id = filters.planId;
  if (filters.popId) params.pop_id = filters.popId;
  if (filters.nasId) params.nas_id = filters.nasId;
  if (filters.oltId) params.olt_id = filters.oltId;
  if (filters.oltId && filters.oltSlot !== '') params.olt_slot = filters.oltSlot;
  if (filters.oltId && filters.oltPon !== '') params.olt_pon = filters.oltPon;
  if (filters.paymentAccountId) params.payment_account_id = filters.paymentAccountId;
  if (filters.contractType) params.contract_type = filters.contractType;
  if (filters.unified) params.unified = filters.unified;
  if (filters.createdFrom) params.created_from = filters.createdFrom;
  if (filters.createdTo) params.created_to = filters.createdTo;
  return params;
}

function accountLabel(account: GatewayAccountListItem): string {
  const type = GATEWAY_TYPE_LABELS[account.gateway] || account.gateway;
  const name = account.apelido ? `${account.apelido} (${type})` : type;
  return account.active ? name : `${name} (inativa)`;
}

function excelRow(row: ConsultaClientRow) {
  const join = (values: string[]) => values.join('\n');
  return {
    Contrato: join(row.contracts.map((contract) => String(contract.id))),
    Cliente: row.name,
    'CPF/CNPJ': row.cpf_cnpj,
    Contato: row.contact,
    Endereco: row.address,
    Cidade: row.city,
    Plano: join(row.contracts.map((contract) => contract.plan_name)),
    Status: join(row.contracts.map((contract) => contract.status_label)),
    Conexao: join(row.contracts.map((contract) => contract.connection_label)),
    POP: join(row.contracts.map((contract) => contract.pop_name)),
    NAS: join(row.contracts.map((contract) => contract.nas_name)),
    OLT: join(row.contracts.map((contract) => contract.olt_name)),
    'Slot/PON': join(row.contracts.map((contract) => contract.slot_pon)),
    Portador: join(row.contracts.map((contract) => contract.portador)),
    Cadastro: join(row.contracts.map((contract) => contract.created_at)),
  };
}

function errorMessage(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(', ');
  if (typeof message === 'string' && message.trim()) return message;
  return fallback;
}

async function blobErrorMessage(err: unknown): Promise<string> {
  const data = (err as { response?: { data?: Blob } })?.response?.data;
  if (data instanceof Blob) {
    try {
      const json = JSON.parse(await data.text()) as { message?: string | string[] };
      if (Array.isArray(json.message)) return json.message.join(', ');
      if (typeof json.message === 'string' && json.message.trim()) return json.message;
    } catch {
      return 'Erro ao exportar PDF';
    }
  }
  return errorMessage(err, 'Erro ao exportar PDF');
}
