'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  extractApiError,
  GatewayAccountListItem,
  GATEWAY_TYPE_LABELS,
  GATEWAY_TYPE_ORDER,
  listGatewayAccounts,
} from '@/lib/gateway-accounts';

type Props = {
  value: string;
  onChange: (accountId: string) => void;
  paymentAccountId?: number | null;
  gateway?: string | null;
  className?: string;
  disabled?: boolean;
};

function resolveDefaultAccountId(
  accounts: GatewayAccountListItem[],
  gateway?: string | null,
): string {
  if (!gateway) return '';
  const ofType = accounts.filter((a) => a.gateway === gateway && a.active);
  const def = ofType.find((a) => a.is_default) || ofType[0];
  return def ? String(def.id) : '';
}

export function usePaymentAccountSelection(
  paymentAccountId?: number | null,
  gateway?: string | null,
) {
  const [accounts, setAccounts] = useState<GatewayAccountListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const initialized = useRef(false);
  const [value, setValue] = useState('');

  useEffect(() => {
    setLoading(true);
    listGatewayAccounts()
      .then(({ data }) => setAccounts(Array.isArray(data) ? data : []))
      .catch((err) => {
        setError(extractApiError(err, 'Erro ao carregar contas portadoras'));
        setAccounts([]);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (loading || initialized.current) return;
    if (paymentAccountId) {
      setValue(String(paymentAccountId));
      initialized.current = true;
      return;
    }
    const fallback = resolveDefaultAccountId(accounts, gateway);
    if (fallback) {
      setValue(fallback);
    }
    initialized.current = true;
  }, [loading, accounts, paymentAccountId, gateway]);

  const currentAccount = useMemo(
    () => (paymentAccountId ? accounts.find((a) => a.id === paymentAccountId) : null),
    [accounts, paymentAccountId],
  );

  const showInactiveWarning =
    !!currentAccount && !currentAccount.active && value === String(currentAccount.id);

  return {
    accounts,
    loading,
    error,
    value,
    setValue,
    showInactiveWarning,
    currentAccount,
  };
}

export default function PaymentAccountSelect({
  value,
  onChange,
  paymentAccountId,
  gateway,
  className = '',
  disabled = false,
}: Props) {
  const { accounts, loading, error, showInactiveWarning, currentAccount } =
    usePaymentAccountSelection(paymentAccountId, gateway);

  const activeByType = useMemo(() => {
    const map = new Map<string, GatewayAccountListItem[]>();
    for (const type of GATEWAY_TYPE_ORDER) {
      map.set(
        type,
        accounts.filter((a) => a.gateway === type && a.active),
      );
    }
    return map;
  }, [accounts]);

  const inactiveCurrent =
    currentAccount && !currentAccount.active && value === String(currentAccount.id)
      ? currentAccount
      : null;

  if (loading) {
    return (
      <div className={`flex items-center gap-2 text-sm text-gray-500 ${className}`}>
        <Loader2 size={14} className="animate-spin" />
        Carregando contas...
      </div>
    );
  }

  const selectClass =
    className ||
    'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-[#0a0a0a] dark:text-gray-100';

  return (
    <div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || accounts.length === 0}
        className={selectClass}
      >
        <option value="">Selecione a conta portadora...</option>
        {inactiveCurrent && (
          <option value={String(inactiveCurrent.id)}>
            Conta atual (inativa) — {inactiveCurrent.apelido || `#${inactiveCurrent.id}`}
          </option>
        )}
        {GATEWAY_TYPE_ORDER.map((type) => {
          const items = activeByType.get(type) || [];
          if (!items.length) return null;
          return (
            <optgroup key={type} label={GATEWAY_TYPE_LABELS[type]}>
              {items.map((account) => (
                <option key={account.id} value={String(account.id)}>
                  {account.apelido?.trim() || `Conta #${account.id}`}
                  {account.is_default ? ' (padrao)' : ''}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {showInactiveWarning && (
        <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
          A conta vinculada a este contrato esta inativa. Selecione uma conta ativa para salvar.
        </p>
      )}
      {value && !showInactiveWarning && (() => {
        const sel = accounts.find((a) => String(a.id) === value);
        if (!sel) return null;
        return (
          <p className="mt-1 text-xs text-gray-500">
            Selecionada: {GATEWAY_TYPE_LABELS[sel.gateway]} — {sel.apelido || `Conta #${sel.id}`}
          </p>
        );
      })()}
    </div>
  );
}
