'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  CreditCard,
  Loader2,
  MoreVertical,
  Plus,
  Star,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import GatewayAccountModal from '@/components/gateways/GatewayAccountModal';
import {
  extractApiError,
  GatewayAccountListItem,
  GatewayAccountType,
  GATEWAY_TYPE_LABELS,
  GATEWAY_TYPE_ORDER,
  listGatewayAccounts,
  setDefaultGatewayAccount,
  toggleGatewayAccountActive,
} from '@/lib/gateway-accounts';

type ConfirmAction =
  | { type: 'set-default'; account: GatewayAccountListItem }
  | { type: 'toggle'; account: GatewayAccountListItem };

function needsPixHolderReview(account: GatewayAccountListItem): boolean {
  if (account.gateway !== 'internal') return false;
  const apelido = account.apelido?.trim() || '';
  const holder = account.pix_holder_name?.trim() || '';
  if (!apelido || !holder) return false;
  return apelido === holder;
}

export default function PortadoresPage() {
  const [accounts, setAccounts] = useState<GatewayAccountListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState<number | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editAccountId, setEditAccountId] = useState<number | undefined>();
  const [createGateway, setCreateGateway] = useState<GatewayAccountType>('efi');
  const [newAccountMenuOpen, setNewAccountMenuOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await listGatewayAccounts();
      setAccounts(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao carregar contas portadoras'));
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const grouped = useMemo(() => {
    const map = new Map<GatewayAccountType, GatewayAccountListItem[]>();
    for (const type of GATEWAY_TYPE_ORDER) {
      map.set(type, []);
    }
    for (const account of accounts) {
      const list = map.get(account.gateway);
      if (list) list.push(account);
    }
    return GATEWAY_TYPE_ORDER.map((type) => ({
      type,
      label: GATEWAY_TYPE_LABELS[type],
      items: map.get(type) || [],
    })).filter((g) => g.items.length > 0 || true);
  }, [accounts]);

  const openCreate = (type: GatewayAccountType) => {
    setModalMode('create');
    setCreateGateway(type);
    setEditAccountId(undefined);
    setModalOpen(true);
    setNewAccountMenuOpen(false);
  };

  const openEdit = (account: GatewayAccountListItem) => {
    setModalMode('edit');
    setEditAccountId(account.id);
    setModalOpen(true);
    setMenuOpen(null);
  };

  const runConfirmAction = async () => {
    if (!confirmAction) return;
    setActionBusy(true);
    setError('');
    try {
      if (confirmAction.type === 'set-default') {
        await setDefaultGatewayAccount(confirmAction.account.id);
      } else {
        const { data } = await toggleGatewayAccountActive(confirmAction.account.id);
        if (data.warning) {
          alert(`Conta atualizada.\n\nAviso: ${data.warning}`);
        }
      }
      setConfirmAction(null);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Erro ao executar acao'));
    } finally {
      setActionBusy(false);
      setMenuOpen(null);
    }
  };

  const toggleConfirmMessage = (account: GatewayAccountListItem) => {
    const action = account.active ? 'desativar' : 'ativar';
    let msg = `Confirma ${action} a conta "${account.apelido || `#${account.id}`}"?`;
    if (account.active && account.is_default) {
      msg +=
        '\n\nEsta conta e a padrao do tipo. Contratos e faturas vinculados podem continuar apontando para ela via payment_account_id.';
    }
    return msg;
  };

  return (
    <div>
      <PageHeader
        title="Contas Portadoras"
        subtitle="Gerencie multiplas contas por gateway (Efi, Asaas, Sicoob, Interno). A configuracao unica legada permanece em Gateway de Pagamento."
        actions={
          <div className="relative">
            <button
              type="button"
              onClick={() => setNewAccountMenuOpen(!newAccountMenuOpen)}
              className="btn-primary"
            >
              <Plus size={16} />
              Nova conta
              <ChevronDown size={14} />
            </button>
            {newAccountMenuOpen && (
              <div className="absolute right-0 top-full z-20 mt-1 w-52 rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-[#1a1a1a]">
                {GATEWAY_TYPE_ORDER.map((type) => (
                  <button
                    key={type}
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
                    onClick={() => openCreate(type)}
                  >
                    {GATEWAY_TYPE_LABELS[type]}
                  </button>
                ))}
              </div>
            )}
          </div>
        }
      />

      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
        </div>
      ) : accounts.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white py-16 text-center dark:border-gray-800 dark:bg-[#111111]">
          <CreditCard className="mx-auto mb-3 h-10 w-10 text-gray-400" />
          <p className="text-sm provix-label">Nenhuma conta portadora cadastrada.</p>
          <p className="mt-1 text-xs text-gray-500">Use Nova conta para criar a primeira conta de um gateway.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {grouped.map((group) => (
            <section key={group.type}>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
                {group.label}
              </h2>
              {group.items.length === 0 ? (
                <p className="text-sm text-gray-500">Nenhuma conta deste tipo.</p>
              ) : (
                <div className="provix-table-wrap overflow-visible">
                  <table className="provix-table">
                    <thead>
                      <tr>
                        <th>Apelido</th>
                        <th>Ambiente</th>
                        <th>Status</th>
                        <th>Padrao</th>
                        <th>Atualizado</th>
                        <th>Acoes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((account) => {
                        const accountKey = Number(account.id);
                        return (
                        <tr key={accountKey}>
                          <td className="font-medium">
                            {account.apelido || `Conta #${account.id}`}
                            {needsPixHolderReview(account) && (
                              <span
                                className="ml-2 inline-flex align-middle text-amber-600 dark:text-amber-400"
                                title="Revise se este e o nome real do titular da chave Pix"
                              >
                                <AlertTriangle size={14} aria-hidden />
                              </span>
                            )}
                            <span className="ml-2 text-xs text-gray-400">id {account.id}</span>
                          </td>
                          <td>
                            <span
                              className={`rounded-full px-2 py-1 text-xs font-medium ${
                                account.sandbox
                                  ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300'
                                  : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
                              }`}
                            >
                              {account.sandbox ? 'Sandbox' : 'Producao'}
                            </span>
                          </td>
                          <td>
                            <span
                              className={`rounded-full px-2 py-1 text-xs font-medium ${
                                account.active
                                  ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                                  : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                              }`}
                            >
                              {account.active ? 'Ativa' : 'Inativa'}
                            </span>
                          </td>
                          <td>
                            {account.is_default ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#DC2626]/15 px-2 py-1 text-xs font-semibold text-[#DC2626]">
                                <Star size={12} />
                                Padrao
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap text-xs text-gray-500">
                            {new Intl.DateTimeFormat('pt-BR', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            }).format(new Date(account.updated_at))}
                          </td>
                          <td className="relative overflow-visible">
                            <div className="relative inline-block">
                              <button
                                type="button"
                                onClick={() => setMenuOpen(menuOpen === accountKey ? null : accountKey)}
                                className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800"
                              >
                                <MoreVertical size={16} />
                              </button>
                              {menuOpen === accountKey && (
                                <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-lg dark:border-gray-700 dark:bg-[#1a1a1a]">
                                  <button
                                    type="button"
                                    className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                    onClick={() => openEdit(account)}
                                  >
                                    Editar
                                  </button>
                                  {account.active && !account.is_default && (
                                    <button
                                      type="button"
                                      className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                      onClick={() => {
                                        setConfirmAction({ type: 'set-default', account });
                                        setMenuOpen(null);
                                      }}
                                    >
                                      Definir como padrao
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                    onClick={() => {
                                      setConfirmAction({ type: 'toggle', account });
                                      setMenuOpen(null);
                                    }}
                                  >
                                    {account.active ? 'Desativar' : 'Ativar'}
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      <GatewayAccountModal
        open={modalOpen}
        mode={modalMode}
        accountId={editAccountId}
        initialGateway={createGateway}
        onClose={() => setModalOpen(false)}
        onSaved={load}
      />

      {confirmAction && (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <h3 className="text-lg font-semibold">
              {confirmAction.type === 'set-default' ? 'Definir conta padrao' : 'Alterar status da conta'}
            </h3>
            <p className="mt-3 whitespace-pre-line text-sm text-gray-600 dark:text-gray-400">
              {confirmAction.type === 'set-default'
                ? `A conta "${confirmAction.account.apelido || `#${confirmAction.account.id}`}" passara a ser a padrao do tipo ${GATEWAY_TYPE_LABELS[confirmAction.account.gateway]}. Novos contratos desse tipo usarao esta conta quando nao houver payment_account_id definido.`
                : toggleConfirmMessage(confirmAction.account)}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={runConfirmAction}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {actionBusy ? 'Processando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
