'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '@/lib/api';
import PaymentAccountSelect, { usePaymentAccountSelection } from '@/components/contracts/PaymentAccountSelect';
import ContractInstallAddressSection from '@/components/contracts/ContractInstallAddressSection';
import PppoeLoginConflictAlert, { pppoeConflictMessage, usePppoeLoginCheck } from '@/components/contracts/PppoeLoginConflictAlert';
import {
  emptyInstallAddressForm,
  installAddressToCreatePayload,
  validateInstallAddressForm,
} from '@/lib/contract-install-address';
import {
  approvePreRegistration,
  preRegistrationError,
  type PreRegistrationDetail,
} from '@/lib/pre-registration-api';

type Props = {
  row: PreRegistrationDetail;
  onCancel: () => void;
  onApproved: (clientId: number, contractId: number) => void;
};

export default function ApprovePreRegistrationForm({ row, onCancel, onApproved }: Props) {
  const [pops, setPops] = useState<Array<{ id: number; name: string; city?: string | null }>>([]);
  const [nasList, setNasList] = useState<Array<{ id: number; name: string }>>([]);
  const [popId, setPopId] = useState('');
  const [nasId, setNasId] = useState('');
  const [pppoeUsername, setPppoeUsername] = useState('');
  const [pppoePassword, setPppoePassword] = useState('');
  const [macAddress, setMacAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'boleto' | 'carne'>(row.payment_method === 'boleto' ? 'boleto' : 'carne');
  const [installAddress, setInstallAddress] = useState(emptyInstallAddressForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pppoeConflict = usePppoeLoginCheck(pppoeUsername);
  const { value: paymentAccountId, setValue: setPaymentAccountId, loading: accountsLoading } = usePaymentAccountSelection(null, null);

  useEffect(() => {
    api.get('/isp/pops').then((response) => setPops(response.data || [])).catch(() => setPops([]));
  }, []);

  const handlePopChange = async (value: string) => {
    setPopId(value);
    setNasId('');
    setNasList([]);
    if (!value) return;
    try {
      const response = await api.get(`/isp/nas/by-pop/${value}`);
      setNasList(response.data || []);
    } catch {
      setNasList([]);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!popId || !nasId) {
      setError('Selecione POP e NAS.');
      return;
    }
    if (!pppoeUsername.trim() || !pppoePassword.trim()) {
      setError('Preencha o login e a senha PPPoE.');
      return;
    }
    const installError = validateInstallAddressForm(installAddress);
    if (installError) {
      setError(installError);
      return;
    }
    if (pppoeConflict) {
      setError(pppoeConflictMessage(pppoeConflict));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const { data } = await approvePreRegistration(row.id, {
        popId: Number(popId),
        nasId: Number(nasId),
        pppoeUsername: pppoeUsername.trim(),
        pppoePassword: pppoePassword.trim(),
        macAddress: macAddress.trim() || undefined,
        paymentAccountId: paymentAccountId ? Number(paymentAccountId) : undefined,
        paymentMethod,
        ...installAddressToCreatePayload(installAddress),
      });
      onApproved(Number(data.client_id), Number(data.contract_id));
    } catch (err) {
      setError(preRegistrationError(err, 'Nao foi possivel aprovar.'));
      setSaving(false);
    }
  };

  const inp = 'w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]';
  const fieldStyle = { background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' };
  const price = row.service_plan_price != null ? Number(row.service_plan_price).toFixed(2).replace('.', ',') : '';

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm provix-label">
        Plano, vencimento e senha da central ja vieram do cliente. Complete a rede e salve para criar o cliente e o contrato.
      </p>
      <div className="grid grid-cols-1 gap-3 rounded-lg border px-3 py-3 text-sm md:grid-cols-2" style={{ borderColor: 'var(--border)' }}>
        <p><span className="provix-label">Plano:</span> {row.service_plan_name || '-'}{price ? ` — R$ ${price}` : ''}</p>
        <p><span className="provix-label">Vencimento:</span> {row.due_day ? `Dia ${row.due_day}` : '-'}</p>
        <p><span className="provix-label">Usuario da central:</span> {row.cpf_cnpj}</p>
        <p><span className="provix-label">Senha da central:</span> {row.portal_password || '-'}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium">POP *</label>
          <select required value={popId} onChange={(e) => handlePopChange(e.target.value)} className={inp} style={fieldStyle}>
            <option value="">Selecione...</option>
            {pops.map((pop) => (
              <option key={pop.id} value={pop.id}>{pop.name}{pop.city ? ` — ${pop.city}` : ''}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">NAS *</label>
          <select required value={nasId} onChange={(e) => setNasId(e.target.value)} disabled={!popId} className={inp} style={fieldStyle}>
            <option value="">{popId ? 'Selecione...' : 'Selecione um POP primeiro'}</option>
            {nasList.map((nas) => (
              <option key={nas.id} value={nas.id}>{nas.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Login PPPoE *</label>
          <input required value={pppoeUsername} onChange={(e) => setPppoeUsername(e.target.value)} className={inp} style={fieldStyle} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <PppoeLoginConflictAlert conflict={pppoeConflict} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Senha PPPoE *</label>
          <input required value={pppoePassword} onChange={(e) => setPppoePassword(e.target.value)} className={inp} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">MAC Address</label>
          <input value={macAddress} onChange={(e) => setMacAddress(e.target.value)} placeholder="AA:BB:CC:DD:EE:FF" className={inp} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Portador</label>
          {accountsLoading ? (
            <div className="flex items-center gap-2 py-2 text-sm provix-label"><Loader2 size={14} className="animate-spin" />Carregando contas...</div>
          ) : (
            <PaymentAccountSelect value={paymentAccountId} onChange={setPaymentAccountId} className={inp} />
          )}
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Pagamento</label>
          <div className="flex gap-2">
            {(['carne', 'boleto'] as const).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={`rounded px-3 py-1.5 text-xs font-medium ${paymentMethod === method ? 'bg-[#DC2626] text-white' : 'border'}`}
                style={paymentMethod === method ? undefined : { borderColor: 'var(--border)', color: 'var(--foreground)' }}
              >
                {method === 'carne' ? 'Carne' : 'Boleto'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <ContractInstallAddressSection value={installAddress} onChange={setInstallAddress} inputClass={inp} />
      {error && <p className="text-sm text-[#DC2626]">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="btn-neutral" disabled={saving}>Cancelar</button>
        <button type="submit" disabled={saving || !!pppoeConflict} className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50">
          {saving ? 'Salvando...' : 'Salvar e aprovar'}
        </button>
      </div>
    </form>
  );
}
