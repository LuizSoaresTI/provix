'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Pencil,
  User,
  FileText,
  DollarSign,
  AlertCircle,
  Paperclip,
  StickyNote,
  History,
  Package,
  Activity,
} from 'lucide-react';
import { getClient } from '@/lib/isp-api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { TabBar } from '@/components/ui/TabBar';
import { PageHeader } from '@/components/ui/PageHeader';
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

const CLIENT_TABS = [
  { id: 'dados', label: 'Dados', icon: User },
  { id: 'contratos', label: 'Contratos', icon: FileText },
  { id: 'equipamentos', label: 'Equipamentos', icon: Package },
  { id: 'financeiro', label: 'Titulos', icon: DollarSign },
  { id: 'trafego', label: 'Extrato de Trafego', icon: Activity },
  { id: 'ocorrencias', label: 'Ocorrencias', icon: AlertCircle },
  { id: 'documentos', label: 'Documentos', icon: Paperclip },
  { id: 'anotacoes', label: 'Anotacoes', icon: StickyNote },
  { id: 'historico', label: 'Historico', icon: History },
];

export default function ClienteDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const { permissions } = useAuth();
  const canViewStock = hasModulePermission(permissions, 'stock', 'view');
  const [client, setClient] = useState<any>(null);
  const [contracts, setContracts] = useState<any[]>([]);
  const [contractPromises, setContractPromises] = useState<Record<string, { promised_date: string }>>({});
  const [tab, setTab] = useState('dados');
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

  const visibleTabs = CLIENT_TABS.filter(
    (t) => t.id !== 'equipamentos' || canViewStock,
  );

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

      <TabBar tabs={visibleTabs} active={tab} onChange={setTab} />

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
                </tr>
              </thead>
              <tbody>
                {contracts.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center provix-label">Nenhum contrato</td></tr>
                ) : (
                  contracts.map((c: any) => (
                    <tr key={c.id} className="cursor-pointer" onClick={() => router.push(`/clientes/${id}/contratos/${c.id}`)}>
                      <td className="font-mono text-xs text-gray-500">{c.id}</td>
                      <td className="font-medium">{c.plan_name || '-'}</td>
                      <td className="font-mono text-xs">{c.pppoe_username || '-'}</td>
                      <td>R$ {(+c.price).toFixed(2)}</td>
                      <td>Dia {c.due_day}</td>
                      <td>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={c.status} />
                          {contractPromises[String(c.id)] && (
                            <PaymentPromiseBadge
                              promisedDate={contractPromises[String(c.id)].promised_date}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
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
