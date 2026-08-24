'use client';
import { useEffect, useState, type MouseEvent } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  Pencil,
  User,
  Copy,
  Check,
} from 'lucide-react';
import { getClient } from '@/lib/isp-api';
import MapLocationPicker from '@/components/common/MapLocationPicker';
import { parseCoord } from '@/lib/map-address-query';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { TabBar } from '@/components/ui/TabBar';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatContractInstallAddress } from '@/lib/contract-install-address';
import { CLIENT_FICHA_TABS, clientFichaPath, isClientFichaTabId } from '@/lib/client-ficha-tabs';
import ClientDocumentsTab from '@/components/clients/ClientDocumentsTab';
import ClientNotesTab from '@/components/clients/ClientNotesTab';
import ClientHistoryTab from '@/components/clients/ClientHistoryTab';
import ClientBillingTab from '@/components/clients/ClientBillingTab';
import ClientOccurrencesTab from '@/components/clients/ClientOccurrencesTab';
import ClientStockTab from '@/components/clients/ClientStockTab';
import ClientTrafficTab from '@/components/clients/ClientTrafficTab';
import PaymentPromiseBadge from '@/components/clients/PaymentPromiseBadge';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';
import api, { getActivePaymentPromises } from '@/lib/api';

export default function ClienteDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { permissions } = useAuth();
  const canViewStock = hasModulePermission(permissions, 'stock', 'view');
  const [client, setClient] = useState<any>(null);
  const [contracts, setContracts] = useState<any[]>([]);
  const [contractPromises, setContractPromises] = useState<Record<string, { promised_date: string }>>({});
  const tabFromUrl = searchParams.get('tab') || 'dados';
  const [tab, setTab] = useState(tabFromUrl);
  const [copiedContractId, setCopiedContractId] = useState<number | string | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ok' | 'not-found' | 'error'>('loading');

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
  }, [id]);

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
    const next = isClientFichaTabId(tabFromUrl) ? tabFromUrl : 'dados';
    const allowed = next === 'equipamentos' && !canViewStock ? 'dados' : next;
    setTab(allowed);
  }, [tabFromUrl, canViewStock]);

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

  const visibleTabs = CLIENT_FICHA_TABS.filter(
    (t) => t.id !== 'equipamentos' || canViewStock,
  );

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
        badge={<StatusBadge status={client.status} />}
        actions={
          <button type="button" onClick={() => router.push(`/clientes/${id}/editar`)} className="btn-neutral">
            <Pencil size={14} />
            Editar
          </button>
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
            <div className="provix-data-row"><span className="provix-label">RG</span><span className="provix-value">{client.rg || '-'}</span></div>
            <div className="provix-data-row"><span className="provix-label">Nascimento</span><span className="provix-value">{client.birth_date ? new Date(client.birth_date).toLocaleDateString('pt-BR') : '-'}</span></div>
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
          <div className="provix-table-wrap">
            <table className="provix-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Plano</th>
                  <th>Login PPPoE</th>
                  <th>Valor</th>
                  <th>Venc.</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {contracts.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center provix-label">Nenhum contrato</td></tr>
                ) : (
                  contracts.map((c: any) => {
                    const installLine = formatContractInstallAddress(c).line;
                    const copied = copiedContractId === c.id;
                    return (
                    <tr key={c.id} className="cursor-pointer" onClick={() => router.push(`/clientes/${id}/contratos/${c.id}`)}>
                      <td className="font-mono text-xs text-gray-500">{c.id}</td>
                      <td>
                        <span className="font-medium">{c.plan_name || '-'}</span>
                        <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                          {installLine || '-'}
                        </span>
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
                      <td>
                        <button
                          type="button"
                          onClick={(e) => copyContractSummary(e, c)}
                          className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                          title="Copiar resumo para atendimento"
                        >
                          {copied ? <Check size={12} className="text-green-500" /> : <Copy size={12} />}
                          {copied ? 'Copiado' : 'Copiar resumo'}
                        </button>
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
