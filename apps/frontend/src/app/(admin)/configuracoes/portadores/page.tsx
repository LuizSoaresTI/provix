'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  ChevronDown,
  CreditCard,
  Loader2,
  MoreVertical,
  Percent,
  Plus,
  Star,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import GatewayAccountModal from '@/components/gateways/GatewayAccountModal';
import SicrediAccountTools from '@/components/gateways/SicrediAccountTools';
import { getBillingSettings, getPaymentPromiseSettings, saveBillingSettings, savePaymentPromiseSettings } from '@/lib/api';
import {
  extractApiError,
  GatewayAccountListItem,
  GatewayAccountType,
  GATEWAY_TYPE_LABELS,
  GATEWAY_TYPE_ORDER,
  listGatewayAccounts,
  setDefaultGatewayAccount,
  toggleGatewayAccountActive,
  deleteGatewayAccount,
} from '@/lib/gateway-accounts';

type ConfirmAction =
  | { type: 'set-default'; account: GatewayAccountListItem }
  | { type: 'toggle'; account: GatewayAccountListItem }
  | { type: 'delete'; account: GatewayAccountListItem };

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
  const [sicrediTools, setSicrediTools] = useState<{
    account: GatewayAccountListItem;
    tab: 'conexao' | 'webhook' | 'monitor';
  } | null>(null);

  const [billingLoading, setBillingLoading] = useState(true);
  const [billingSaving, setBillingSaving] = useState(false);
  const [billingError, setBillingError] = useState('');
  const [billingOk, setBillingOk] = useState('');
  const [finePercentage, setFinePercentage] = useState('2');
  const [interestDaily, setInterestDaily] = useState('0.033');
  const [skipWeekendBlocking, setSkipWeekendBlocking] = useState(false);
  const [promiseLoading, setPromiseLoading] = useState(true);
  const [promiseSaving, setPromiseSaving] = useState(false);
  const [promiseError, setPromiseError] = useState('');
  const [promiseOk, setPromiseOk] = useState('');
  const [promiseMaxDays, setPromiseMaxDays] = useState('5');
  const [promiseMaxCount, setPromiseMaxCount] = useState('2');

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

  const loadBilling = useCallback(async () => {
    setBillingLoading(true);
    setBillingError('');
    try {
      const { data } = await getBillingSettings();
      setFinePercentage(String(data.fine_percentage ?? 2));
      setInterestDaily(String(data.interest_daily ?? 0.033));
      setSkipWeekendBlocking(!!data.skip_weekend_blocking);
    } catch {
      setBillingError('Erro ao carregar multa e juros');
    } finally {
      setBillingLoading(false);
    }
  }, []);

  const loadPromiseSettings = useCallback(async () => {
    setPromiseLoading(true);
    setPromiseError('');
    try {
      const { data } = await getPaymentPromiseSettings();
      setPromiseMaxDays(String(data?.promise_max_days ?? 5));
      setPromiseMaxCount(String(data?.promise_max_per_month ?? 2));
    } catch {
      setPromiseError('Erro ao carregar regras de promessa de pagamento');
    } finally {
      setPromiseLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    loadBilling();
    loadPromiseSettings();
  }, [load, loadBilling, loadPromiseSettings]);

  const savePromiseSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromiseSaving(true);
    setPromiseError('');
    setPromiseOk('');
    const days = parseInt(promiseMaxDays, 10);
    const quantity = parseInt(promiseMaxCount, 10);
    if (!Number.isFinite(days) || days < 1 || days > 30) {
      setPromiseError('Dias totais devem ficar entre 1 e 30.');
      setPromiseSaving(false);
      return;
    }
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 12) {
      setPromiseError('Quantidade de promessas deve ficar entre 1 e 12.');
      setPromiseSaving(false);
      return;
    }
    try {
      const { data } = await savePaymentPromiseSettings({
        promise_max_days: days,
        promise_max_per_month: quantity,
      });
      setPromiseMaxDays(String(data.promise_max_days));
      setPromiseMaxCount(String(data.promise_max_per_month));
      setPromiseOk('Regras de promessa salvas.');
    } catch (err) {
      setPromiseError(extractApiError(err, 'Erro ao salvar regras de promessa'));
    } finally {
      setPromiseSaving(false);
    }
  };

  const saveBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    setBillingSaving(true);
    setBillingError('');
    setBillingOk('');
    const fine = parseFloat(finePercentage.replace(',', '.'));
    const interest = parseFloat(interestDaily.replace(',', '.'));
    if (Number.isNaN(fine) || fine < 0 || fine > 100) {
      setBillingError('Multa invalida. Informe um valor entre 0 e 100.');
      setBillingSaving(false);
      return;
    }
    if (Number.isNaN(interest) || interest < 0 || interest > 10) {
      setBillingError('Juros invalido. Informe um valor entre 0 e 10.');
      setBillingSaving(false);
      return;
    }
    try {
      const { data } = await saveBillingSettings({
        fine_percentage: fine,
        interest_daily: interest,
        skip_weekend_blocking: skipWeekendBlocking,
      });
      setFinePercentage(String(data.fine_percentage));
      setInterestDaily(String(data.interest_daily));
      setSkipWeekendBlocking(!!data.skip_weekend_blocking);
      setBillingOk('Configuracoes de cobranca salvas.');
    } catch (err) {
      setBillingError(extractApiError(err, 'Erro ao salvar multa e juros'));
    } finally {
      setBillingSaving(false);
    }
  };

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
      } else if (confirmAction.type === 'delete') {
        const { data } = await deleteGatewayAccount(confirmAction.account.id);
        if (data.warning) {
          alert(`Conta excluida.\n\n${data.warning}`);
        }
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
        subtitle="Gerencie multiplas contas por gateway (Efi, Asaas, Sicoob, Interno, Sicredi). A configuracao unica legada permanece em Gateway de Pagamento."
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

      <section className="mb-8 provix-card">
        <div className="mb-4 flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#DC2626]/10 text-[#DC2626]">
            <Percent size={20} />
          </div>
          <div>
            <h2 className="text-base font-semibold">Multa e Juros</h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              Padrao do provedor para faturas vencidas e instrucoes nos boletos. Ao salvar, os
              valores sao replicados em todas as contas abaixo. Cada conta pode ter ajuste
              individual ao editar.
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Referencia usual: multa 2% + juros 0,033% ao dia (aprox. 1% ao mes).
            </p>
            <p className="mt-1 text-xs text-gray-500">
              A opcao de nao bloquear no fim de semana vale a partir do proximo sabado/domingo,
              apos salvar.
            </p>
          </div>
        </div>

        {billingLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
          </div>
        ) : (
          <form onSubmit={saveBilling} className="max-w-xl space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">Multa por atraso (%)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900"
                  value={finePercentage}
                  onChange={(e) => setFinePercentage(e.target.value)}
                  placeholder="2"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Juros diario (%)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900"
                  value={interestDaily}
                  onChange={(e) => setInterestDaily(e.target.value)}
                  placeholder="0.033"
                />
              </div>
            </div>
            <label className="flex items-start gap-3 rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700">
              <input
                type="checkbox"
                className="mt-1"
                checked={skipWeekendBlocking}
                onChange={(e) => setSkipWeekendBlocking(e.target.checked)}
              />
              <span>
                <span className="block font-medium">Nao bloquear em fins de semana</span>
                <span className="mt-1 block text-xs text-gray-500">
                  O banco so processa pagamentos em dias uteis — evita suspender clientes que ja
                  pagaram mas ainda nao tiveram o pagamento confirmado.
                </span>
              </span>
            </label>
            {billingError && <p className="text-sm text-red-500">{billingError}</p>}
            {billingOk && <p className="text-sm text-green-600 dark:text-green-400">{billingOk}</p>}
            <button
              type="submit"
              disabled={billingSaving}
              className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
            >
              {billingSaving && <Loader2 size={14} className="animate-spin" />}
              Salvar configuracoes de cobranca
            </button>
          </form>
        )}
      </section>

      <section className="mb-8 provix-card">
        <div className="mb-4 flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#DC2626]/10 text-[#DC2626]">
            <CalendarClock size={20} />
          </div>
          <div>
            <h2 className="text-base font-semibold">Promessa de pagamento</h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              Regras deste provedor. Valem no painel e na API publica. Os dias da promessa contam
              depois da tolerancia de bloqueio, e todas as promessas dessa fatura compartilham o mesmo total.
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Exemplo: vencimento 25/11, tolerancia de 5 dias e 5 dias de promessa. O bloqueio cai em
              01/12 e a promessa pode ser concedida ate 05/12. A tolerancia fica em cada conta, no campo
              Dias tolerancia bloqueio. Fatura com 30 dias ou mais de atraso, ou mais de uma fatura
              vencida em aberto, continua recusada.
            </p>
          </div>
        </div>

        {promiseLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
          </div>
        ) : (
          <form onSubmit={savePromiseSettings} className="max-w-xl space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">Dias totais da promessa</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900"
                  value={promiseMaxDays}
                  onChange={(e) => setPromiseMaxDays(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Quantidade de promessas</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900"
                  value={promiseMaxCount}
                  onChange={(e) => setPromiseMaxCount(e.target.value)}
                />
              </div>
            </div>
            {promiseError && <p className="text-sm text-red-500">{promiseError}</p>}
            {promiseOk && <p className="text-sm text-green-600 dark:text-green-400">{promiseOk}</p>}
            <button
              type="submit"
              disabled={promiseSaving}
              className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
            >
              {promiseSaving && <Loader2 size={14} className="animate-spin" />}
              Salvar regras de promessa
            </button>
          </form>
        )}
      </section>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
        </div>
      ) : accounts.length === 0 ? (
        <div className="provix-card py-16 text-center">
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
                                  {account.gateway === 'sicredi' && (
                                    <>
                                      <button
                                        type="button"
                                        className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                        onClick={() => {
                                          setSicrediTools({ account, tab: 'conexao' });
                                          setMenuOpen(null);
                                        }}
                                      >
                                        Testar conexao
                                      </button>
                                      <button
                                        type="button"
                                        className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                        onClick={() => {
                                          setSicrediTools({ account, tab: 'webhook' });
                                          setMenuOpen(null);
                                        }}
                                      >
                                        Webhook
                                      </button>
                                      <button
                                        type="button"
                                        className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                        onClick={() => {
                                          setSicrediTools({ account, tab: 'monitor' });
                                          setMenuOpen(null);
                                        }}
                                      >
                                        Monitoramento
                                      </button>
                                    </>
                                  )}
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
                                  <button
                                    type="button"
                                    className="w-full px-3 py-2 text-left text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950"
                                    onClick={() => {
                                      setConfirmAction({ type: 'delete', account });
                                      setMenuOpen(null);
                                    }}
                                  >
                                    Excluir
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

      <SicrediAccountTools
        open={!!sicrediTools}
        accountId={sicrediTools?.account.id ?? null}
        apelido={sicrediTools?.account.apelido ?? null}
        sandbox={!!sicrediTools?.account.sandbox}
        initialTab={sicrediTools?.tab ?? 'conexao'}
        onClose={() => setSicrediTools(null)}
      />

      {confirmAction && (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <h3 className="text-lg font-semibold">
              {confirmAction.type === 'set-default'
                ? 'Definir conta padrao'
                : confirmAction.type === 'delete'
                  ? 'Excluir conta portadora'
                  : 'Alterar status da conta'}
            </h3>
            <p className="mt-3 whitespace-pre-line text-sm text-gray-600 dark:text-gray-400">
              {confirmAction.type === 'set-default'
                ? `A conta "${confirmAction.account.apelido || `#${confirmAction.account.id}`}" passara a ser a padrao do tipo ${GATEWAY_TYPE_LABELS[confirmAction.account.gateway]}. Novos contratos desse tipo usarao esta conta quando nao houver payment_account_id definido.`
                : confirmAction.type === 'delete'
                  ? `Excluir a conta "${confirmAction.account.apelido || `#${confirmAction.account.id}`}" (id ${confirmAction.account.id})?\n\nEla sai da lista de portadoras. Contratos deixam de usar esta conta. Faturas ja geradas permanecem no historico.`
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
