'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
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
    <div className="w-full max-w-[280px] lg:ml-auto">
      <span className="provix-label block">Portador de cobranca</span>
      <div className="mt-1 flex items-start gap-2">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Loader2 size={14} className="animate-spin" />
            Carregando...
          </div>
        ) : (
          <div className="min-w-0 w-[200px] shrink-0">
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
          className="shrink-0 rounded-lg border border-[#DC2626] px-3 py-2 text-xs font-medium text-[#DC2626] disabled:opacity-50"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : 'Salvar'}
        </button>
      </div>
      {gateway && (
        <p className="mt-1 text-xs text-gray-500">
          Tipo no contrato: {GATEWAY_TYPE_LABELS[gateway as keyof typeof GATEWAY_TYPE_LABELS] || gateway}
          {selectedAccount ? ` · conta #${selectedAccount.id}` : paymentAccountId ? ` · conta #${paymentAccountId}` : ''}
        </p>
      )}
    </div>
  );
}
