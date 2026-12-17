'use client';

import { useState } from 'react';
import { IoSyncOutline } from 'react-icons/io5';
import { updateContract } from '@/lib/isp-api';
import PaymentAccountSelect, { usePaymentAccountSelection } from './PaymentAccountSelect';
import { GATEWAY_TYPE_LABELS } from '@/lib/gateway-accounts';

type Props = {
  contractId: string;
  gateway?: string | null;
  paymentAccountId?: number | null;
  onSaved: () => void;
};

export default function ContractGatewayFields({
  contractId,
  gateway,
  paymentAccountId,
  onSaved,
}: Props) {
  const {
    accounts,
    loading,
    value,
    setValue,
    showInactiveWarning,
  } = usePaymentAccountSelection(paymentAccountId, gateway);

  const [saving, setSaving] = useState(false);

  const selectedAccount = accounts.find((a) => String(a.id) === value);
  const unchanged = !value || value === String(paymentAccountId ?? '');

  const handleSave = async () => {
    if (!value) {
      alert('Selecione a conta portadora de cobranca');
      return;
    }
    if (showInactiveWarning) {
      alert('A conta atual esta inativa. Selecione uma conta ativa antes de salvar.');
      return;
    }
    setSaving(true);
    try {
      await updateContract(contractId, { paymentAccountId: Number(value) });
      onSaved();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string | string[] } } };
      const msg = err.response?.data?.message;
      alert(Array.isArray(msg) ? msg.join(', ') : msg || 'Erro ao salvar portador');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <span className="block text-[11px] font-semibold text-gray-800 dark:text-white/85">
        Portador de Cobrança
      </span>
      <div className="mt-1.5 flex items-center gap-2">
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <IoSyncOutline size={14} className="animate-spin" />
            Carregando...
          </div>
        ) : (
          <div className="min-w-0 flex-1">
            <PaymentAccountSelect
              value={value}
              onChange={setValue}
              paymentAccountId={paymentAccountId}
              gateway={gateway}
            />
          </div>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || loading || unchanged || showInactiveWarning}
          className="shrink-0 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]"
        >
          {saving ? <IoSyncOutline size={14} className="animate-spin" /> : 'Salvar'}
        </button>
      </div>
      {gateway && (
        <p className="mt-1.5 text-[11px] text-gray-500 dark:text-white/45">
          Selecionado: {GATEWAY_TYPE_LABELS[gateway as keyof typeof GATEWAY_TYPE_LABELS] || gateway}
          {selectedAccount
            ? ` — conta #${selectedAccount.id}`
            : paymentAccountId
              ? ` — conta #${paymentAccountId}`
              : ''}
        </p>
      )}
    </div>
  );
}
