'use client';
import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  Pencil,
  User,
  Copy,
  Check,
  FileText,
  Loader2,
} from 'lucide-react';
import { getClient } from '@/lib/isp-api';
import { formatDateBr } from '@/lib/format-date';
import MapLocationPicker from '@/components/common/MapLocationPicker';
import { parseCoord } from '@/lib/map-address-query';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { TabBar } from '@/components/ui/TabBar';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatContractInstallAddress } from '@/lib/contract-install-address';
import { clientFichaPath, resolveClientFichaTab, visibleClientFichaTabs } from '@/lib/client-ficha-tabs';
import ClientDocumentsTab from '@/components/clients/ClientDocumentsTab';
import ClientNotesTab from '@/components/clients/ClientNotesTab';
import ClientHistoryTab from '@/components/clients/ClientHistoryTab';
import ClientBillingTab from '@/components/clients/ClientBillingTab';
import ClientOccurrencesTab from '@/components/clients/ClientOccurrencesTab';
import ClientStockTab from '@/components/clients/ClientStockTab';
import ClientTrafficTab from '@/components/clients/ClientTrafficTab';
import PaymentPromiseBadge from '@/components/clients/PaymentPromiseBadge';
import ContractListActions from '@/components/contracts/ContractListActions';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';
import api, { getActivePaymentPromises } from '@/lib/api';
import { downloadSignedDocument, getClientSignatureFlags, signatureBlobError } from '@/lib/contract-signature-api';

function formatContractCreatedAt(value: unknown): string {
  if (!value) return '-';
  const raw = value instanceof Date ? value : new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(raw.getTime())) return '-';
  return raw.toLocaleDateString('pt-BR');
}

function clientHeaderStatus(clientStatus: string, contracts: any[]): string {
  if (contracts.some((c) => String(c.status) === 'suspended')) return 'suspended';
  return clientStatus;
}

function unifiedGroupIds(list: any[]): number[] {
  const children = list.filter((c) => c.unified_billing_parent_id != null && c.unified_billing_parent_id !== '');
  if (!children.length) return [];
  const parentId = Number(children[0].unified_billing_parent_id);
  return list
    .filter((c) => Number(c.id) === parentId || Number(c.unified_billing_parent_id) === parentId)
    .map((c) => Number(c.id));
}

export default function ClienteDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { permissions } = useAuth();
  const canEditClient = hasModulePermission(permissions, 'clients', 'edit');
  const [client, setClient] = useState<any>(null);
  const [contracts, setContracts] = useState<any[]>([]);
  const [contractPromises, setContractPromises] = useState<Record<string, { promised_date: string }>>({});
  const tabFromUrl = searchParams.get('tab') || 'dados';
  const [tab, setTab] = useState(() => resolveClientFichaTab(tabFromUrl, permissions));
  const [copiedContractId, setCopiedContractId] = useState<number | string | null>(null);
  const [signedFlags, setSignedFlags] = useState<Record<string, { comodato: boolean }>>({});
  const [openingDoc, setOpeningDoc] = useState('');
  const [loadState, setLoadState] = useState<'loading' | 'ok' | 'not-found' | 'error'>('loading');
  const [unifiedEnabled, setUnifiedEnabled] = useState(false);
  const [unifiedSelectedIds, setUnifiedSelectedIds] = useState<number[]>([]);
  const [unifiedSaving, setUnifiedSaving] = useState(false);
  const [unifiedMessage, setUnifiedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoadState('loading');
    setClient(null);
    setContracts([]);
    getClient(id as string)
      .then((r) => {
        setClient(r.data);
        setLoadState('ok');
      })
      .catch((err) => {
        setLoadState(err?.response?.status === 404 ? 'not-found' : 'error');
      });
    api.get(`/isp/contracts/client/${id}`).then((r) => setContracts(r.data)).catch(() => {});
    getClientSignatureFlags(id as string)
      .then((r) => {
        const map: Record<string, { comodato: boolean }> = {};
        (Array.isArray(r.data) ? r.data : []).forEach((row) => {
          if (row.status === 'signed') map[String(row.contractId)] = { comodato: row.comodato };
        });
        setSignedFlags(map);
      })
      .catch(() => setSignedFlags({}));
  }, [id]);

  const reloadContracts = useCallback(() => {
    if (!id) return;
    api.get(`/isp/contracts/client/${id}`).then((r) => setContracts(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, [id]);

  const openSignedDocument = async (contractId: number | string, kind: 'contrato' | 'comodato') => {
    setOpeningDoc(`${contractId}:${kind}`);
    try {
      const response = await downloadSignedDocument(contractId, kind);
      const url = URL.createObjectURL(response.data);
      window.open(url, '_blank', 'noopener');
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      alert(await signatureBlobError(error, 'Nao foi possivel abrir o documento assinado.'));
    } finally {
      setOpeningDoc('');
    }
  };

  useEffect(() => {
    const ids = unifiedGroupIds(contracts);
    setUnifiedEnabled(ids.length > 0);
    setUnifiedSelectedIds(ids);
  }, [contracts]);

  useEffect(() => {
    getActivePaymentPromises()
      .then((r) => {
        const map: Record<string, { promised_date: string }> = {};
        (Array.isArray(r.data) ? r.data : []).forEach((p: { contract_id: number; promised_date: string }) => {
          map[String(p.contract_id)] = { promised_date: p.promised_date };
        });
        setContractPromises(map);
      })
      .catch(() => setContractPromises({}));
  }, [contracts.length]);

  useEffect(() => {
    setTab(resolveClientFichaTab(tabFromUrl, permissions));
  }, [tabFromUrl, permissions]);

  if (loadState === 'loading') {
    return (
      <div className="flex justify-center py-12">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  if (loadState === 'not-found') {
    return (
      <div className="mx-auto max-w-lg py-16 text-center space-y-4">
        <h1 className="text-xl font-semibold">Cliente nao encontrado</h1>
        <p className="text-sm text-muted-foreground">
          O cliente #{id} nao existe neste provedor. Isso pode ocorrer apos uma reimportacao MK-Auth
          ou se o link estiver desatualizado.
        </p>
        <button type="button" onClick={() => router.push('/clientes')} className="btn-primary">
          Voltar para lista de clientes
        </button>
      </div>
    );
  }

  if (loadState === 'error' || !client) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center space-y-4">
        <h1 className="text-xl font-semibold">Erro ao carregar cliente</h1>
        <button type="button" onClick={() => router.push('/clientes')} className="btn-primary">
          Voltar para lista de clientes
        </button>
      </div>
    );
  }

  const subtitle = [client.cpf_cnpj, client.phone || client.whatsapp || client.email].filter(Boolean).join(' · ');

  const isSkipAutoBilling = (c: { skip_auto_billing?: number | boolean | null }) =>
    Number(c.skip_auto_billing) === 1 || c.skip_auto_billing === true;

  const unifyableContracts = contracts.filter((c: any) => c.status !== 'cancelled');

  const saveUnifiedBilling = async () => {
    if (!id) return;
    setUnifiedSaving(true);
    setUnifiedMessage(null);
    try {
      const res = await api.put(`/isp/contracts/client/${id}/cobranca-unificada`, {
        enabled: unifiedEnabled,
        contract_ids: unifiedEnabled ? unifiedSelectedIds : [],
      });
      setUnifiedMessage(res.data?.message || 'Cobranca unificada salva');
      const r = await api.get(`/isp/contracts/client/${id}`);
      setContracts(r.data);
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setUnifiedMessage(Array.isArray(msg) ? msg.join(', ') : msg || 'Nao foi possivel salvar a cobranca unificada');
    } finally {
      setUnifiedSaving(false);
    }
  };

  const copyContractSummary = async (e: MouseEvent, c: any) => {
    e.stopPropagation();
    e.preventDefault();
    const address = formatContractInstallAddress(c).line;
    const text = [
      `Nome: ${client.name || '-'}`,
      `Login: ${c.pppoe_username || '-'}`,
      `Senha: ${c.pppoe_password || '-'}`,
      `Plano: ${c.plan_name || '-'}`,
      `Endereco: ${address || '-'}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedContractId(c.id);
      window.setTimeout(() => setCopiedContractId(null), 2000);
    } catch {
      alert('Nao foi possivel copiar o resumo.');
    }
  };

  const visibleTabs = visibleClientFichaTabs(permissions);

  const handleClientTabChange = (tabId: string) => {
    setTab(tabId);
    router.push(clientFichaPath(id as string, tabId), { scroll: false });
  };

  return (
    <div>
      <PageHeader
        avatar={client.name?.slice(0, 2).toUpperCase()}
        title={client.name}
        subtitle={subtitle}
        badge={<StatusBadge status={clientHeaderStatus(client.status, contracts)} />}
        actions={
          canEditClient ? (
          <button type="button" onClick={() => router.push(`/clientes/${id}/editar`)} className="btn-neutral">
            <Pencil size={14} />
            Editar
          </button>
          ) : undefined
        }
      />

      <TabBar tabs={visibleTabs} active={tab} onChange={handleClientTabChange} />

      {tab === 'dados' && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="provix-card">
            <h3 className="provix-card-title">
              <User size={16} className="provix-card-title-icon" />
              Dados Pessoais
            </h3>
            <div className="provix-data-row"><span className="provix-label">Nome</span><span className="provix-value">{client.name}</span></div>
            <div className="provix-data-row"><span className="provix-label">CPF/CNPJ</span><span className="provix-value">{client.cpf_cnpj || '-'}</span></div>
            {(client.person_type === 'pj' || client.inscricao_estadual) && (
              <div className="provix-data-row"><span className="provix-label">Inscricao Estadual</span><span className="provix-value">{client.inscricao_estadual || '-'}</span></div>
            )}
            <div className="provix-data-row"><span className="provix-label">RG</span><span className="provix-value">{client.rg || '-'}</span></div>
            <div className="provix-data-row"><span className="provix-label">Nascimento</span><span className="provix-value">{client.birth_date ? formatDateBr(client.birth_date) : '-'}</span></div>
          </div>
          <div className="provix-card">
            <h3 className="provix-card-title">
              <User size={16} className="provix-card-title-icon" />
              Contato
            </h3>
            <div className="provix-data-row"><span className="provix-label">E-mail</span><span className="provix-value">{client.email || '-'}</span></div>
            <div className="provix-data-row"><span className="provix-label">Telefone</span><span className="provix-value">{client.phone || '-'}</span></div>
            <div className="provix-data-row"><span className="provix-label">WhatsApp</span><span className="provix-value">{client.whatsapp || '-'}</span></div>
          </div>
          <div className="provix-card md:col-span-2">
            <h3 className="provix-card-title">
              <User size={16} className="provix-card-title-icon" />
              Endereco
            </h3>
            <p className="provix-value text-[13px]">
              {client.address_street}{client.address_number ? `, ${client.address_number}` : ''}{client.address_complement ? ` - ${client.address_complement}` : ''}
            </p>
            <p className="provix-label mt-1 text-[13px]">
              {client.address_neighborhood}{client.address_city ? `, ${client.address_city}` : ''}{client.address_state ? ` - ${client.address_state}` : ''} {client.address_zip}
            </p>
          </div>
          <div className="md:col-span-2">
            <MapLocationPicker
              readOnly
              initialLat={parseCoord(client.address_lat)}
              initialLng={parseCoord(client.address_lng)}
            />
          </div>
        </div>
      )}

      {tab === 'contratos' && (
        <div>
          <div className="mb-4 flex justify-end">
            <button type="button" onClick={() => router.push(`/contratos/novo?clientId=${id}`)} className="btn-primary">
              Novo contrato
            </button>
          </div>
          {unifyableContracts.length >= 2 && (
            <div className="provix-card mb-4 space-y-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={unifiedEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUnifiedEnabled(checked);
                    setUnifiedMessage(null);
                    if (checked && unifiedSelectedIds.length === 0) {
                      setUnifiedSelectedIds(unifyableContracts.map((c: any) => Number(c.id)));
                    }
                  }}
                />
                Unificar cobranca
              </label>
              {unifiedEnabled && (
                <>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    O contrato mais antigo do grupo e o principal (vencimento, portador e forma de cobranca).
                    Os demais deixam de emitir titulo proprio; o valor entra na fatura unica.
                    Atraso bloqueia todos os PPPoE do grupo; a baixa libera todos.
                  </p>
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">
                    Contratos a unificar
                    <select
                      multiple
                      size={Math.min(Math.max(unifyableContracts.length, 2), 8)}
                      className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#0a0a0a] dark:text-gray-100"
                      value={unifiedSelectedIds.map(String)}
                      onChange={(e) => {
                        const selected = Array.from(e.target.selectedOptions).map((opt) => Number(opt.value));
                        setUnifiedSelectedIds(selected);
                      }}
                    >
                      {unifyableContracts.map((c: any) => (
                        <option key={c.id} value={c.id}>
                          ID {c.id} — {c.plan_name || 'Plano'} — R$ {(+c.price).toFixed(2)} — cadastro {formatContractCreatedAt(c.created_at)}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className="btn-primary text-sm"
                  disabled={unifiedSaving}
                  onClick={saveUnifiedBilling}
                >
                  {unifiedSaving ? 'Salvando...' : 'Salvar cobranca unificada'}
                </button>
                {unifiedMessage && (
                  <span className="text-xs text-gray-600 dark:text-gray-300">{unifiedMessage}</span>
                )}
              </div>
            </div>
          )}
          <div className="provix-table-wrap">
            <table className="provix-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Plano</th>
                  <th>Data de Cadastro</th>
                  <th>Login PPPoE</th>
                  <th>Valor</th>
                  <th>Venc.</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {contracts.length === 0 ? (
                  <tr><td colSpan={8} className="py-8 text-center provix-label">Nenhum contrato</td></tr>
                ) : (
                  contracts.map((c: any) => {
                    const installLine = formatContractInstallAddress(c).line;
                    const copied = copiedContractId === c.id;
                    const isChild = c.unified_billing_parent_id != null && c.unified_billing_parent_id !== '';
                    const isParent = !isChild && contracts.some(
                      (other: any) => Number(other.unified_billing_parent_id) === Number(c.id),
                    );
                    return (
                    <tr key={c.id} className="cursor-pointer" onClick={() => router.push(`/clientes/${id}/contratos/${c.id}`)}>
                      <td className="font-mono text-xs text-gray-500">{c.id}</td>
                      <td>
                        <span className="font-medium">{c.plan_name || '-'}</span>
                        <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                          {installLine || '-'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap text-xs text-gray-600 dark:text-gray-300">
                        {formatContractCreatedAt(c.created_at)}
                      </td>
                      <td className="font-mono text-xs">{c.pppoe_username || '-'}</td>
                      <td>R$ {(+c.price).toFixed(2)}</td>
                      <td>Dia {c.due_day}</td>
                      <td>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={c.status} />
                          {c.is_online ? (
                            <StatusBadge status="online" />
                          ) : (
                            <StatusBadge status="inactive" labels={{ inactive: 'Offline' }} />
                          )}
                          {isParent && (
                            <span
                              className="inline-flex items-center rounded-full border border-orange-300 bg-orange-50 px-2 py-0.5 text-[10px] font-medium text-orange-800 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200"
                              title="Contrato principal da cobranca unificada"
                            >
                              Principal unificado
                            </span>
                          )}
                          {isChild && (
                            <span
                              className="inline-flex items-center rounded-full border border-orange-300 bg-orange-50 px-2 py-0.5 text-[10px] font-medium text-orange-800 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200"
                              title={`Cobranca no contrato #${c.unified_billing_parent_id}`}
                            >
                              Unificado no #{c.unified_billing_parent_id}
                            </span>
                          )}
                          {isSkipAutoBilling(c) && (
                            <span
                              className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                              title="Nao gera fatura e nao suspende automaticamente"
                            >
                              Nao cobra / Nao suspende
                            </span>
                          )}
                          {contractPromises[String(c.id)] && (
                            <PaymentPromiseBadge
                              promisedDate={contractPromises[String(c.id)].promised_date}
                            />
                          )}
                        </div>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col items-start gap-2">
                          <button
                            type="button"
                            onClick={(e) => copyContractSummary(e, c)}
                            className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                            title="Copiar resumo para atendimento"
                          >
                            {copied ? <Check size={12} className="text-green-500" /> : <Copy size={12} />}
                            {copied ? 'Copiado' : 'Copiar resumo'}
                          </button>
                          {signedFlags[String(c.id)] && (
                            <div className="flex flex-col items-start gap-1">
                              <button
                                type="button"
                                disabled={openingDoc !== ''}
                                onClick={() => openSignedDocument(c.id, 'contrato')}
                                className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:hover:bg-gray-800"
                              >
                                {openingDoc === `${c.id}:contrato` ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
                                Ver contrato assinado
                              </button>
                              {signedFlags[String(c.id)].comodato && (
                                <button
                                  type="button"
                                  disabled={openingDoc !== ''}
                                  onClick={() => openSignedDocument(c.id, 'comodato')}
                                  className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:hover:bg-gray-800"
                                >
                                  {openingDoc === `${c.id}:comodato` ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
                                  Ver comodato assinado
                                </button>
                              )}
                            </div>
                          )}
                          <ContractListActions
                            contract={c}
                            clientId={String(id)}
                            clientName={client.name || ''}
                            onChanged={reloadContracts}
                          />
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'equipamentos' && (
        <ClientStockTab clientId={id as string} contracts={contracts} />
      )}

      {tab === 'financeiro' && (
        <ClientBillingTab clientId={id as string} clientName={client.name} contracts={contracts} />
      )}

      {tab === 'trafego' && (
        <ClientTrafficTab clientId={id as string} clientName={client.name} contracts={contracts} />
      )}

      {tab === 'ocorrencias' && (
        <ClientOccurrencesTab clientId={id as string} clientName={client.name} contracts={contracts} />
      )}

      {tab === 'documentos' && (
        <ClientDocumentsTab clientId={id as string} contracts={contracts} />
      )}

      {tab === 'anotacoes' && (
        <ClientNotesTab clientId={id as string} contracts={contracts} />
      )}

      {tab === 'historico' && (
        <ClientHistoryTab clientId={id as string} />
      )}
    </div>
  );
}
