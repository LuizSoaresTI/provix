'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '@/lib/api';
import { getPops, updateContract } from '@/lib/isp-api';
import ContractInstallAddressSection from '@/components/contracts/ContractInstallAddressSection';
import {
  emptyInstallAddressForm,
  installAddressFormFromContract,
  installAddressToUpdatePayload,
  validateInstallAddressForm,
  type InstallAddressForm,
} from '@/lib/contract-install-address';
import { useAllowedDueDays } from '@/hooks/useAllowedDueDays';

type Pop = { id: number; name: string };
type Nas = { id: number; name: string; pop_id?: number };

type ContractLike = {
  type?: string;
  price?: number | string;
  payment_type?: string;
  payment_method?: string;
  due_day?: number;
  start_date?: string | null;
  pop_id?: number | null;
  nas_id?: number | null;
  install_address_same_as_client?: number | boolean | null;
  install_address_street?: string | null;
  install_address_number?: string | null;
  install_address_complement?: string | null;
  install_address_neighborhood?: string | null;
  install_address_city?: string | null;
  install_address_state?: string | null;
  install_address_ibge_code?: string | null;
  install_address_zone?: string | null;
  install_address_zip?: string | null;
  install_address_lat?: string | number | null;
  install_address_lng?: string | number | null;
  installation_address?: string | null;
  skip_auto_billing?: number | boolean | null;
};

type Props = {
  open: boolean;
  onClose: () => void;
  contractId: number | string;
  contract: ContractLike;
  onSaved: () => void;
};

const inp =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#0a0a0a] dark:text-gray-100';

const TYPE_OPTIONS = [
  { value: 'residencial', label: 'Residencial' },
  { value: 'residencial_comodato', label: 'Residencial + Comodato' },
  { value: 'empresarial', label: 'Empresarial' },
] as const;

function toDateInput(value?: string | null): string {
  if (!value) return '';
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function apiErrorMessage(err: any): string {
  const msg = err?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return err?.message || 'Nao foi possivel salvar o contrato.';
}

export default function EditContractModal({
  open,
  onClose,
  contractId,
  contract,
  onSaved,
}: Props) {
  const [type, setType] = useState('residencial');
  const [price, setPrice] = useState('');
  const [paymentType, setPaymentType] = useState('boleto');
  const [dueDay, setDueDay] = useState('10');
  const { dueDays: allowedDueDays } = useAllowedDueDays();
  const currentDueDay = contract?.due_day != null ? Number(contract.due_day) : null;
  const dueDayOptions =
    currentDueDay != null && !allowedDueDays.includes(currentDueDay)
      ? [...allowedDueDays, currentDueDay].sort((a, b) => a - b)
      : allowedDueDays;
  const [startDate, setStartDate] = useState('');
  const [popId, setPopId] = useState('');
  const [nasId, setNasId] = useState('');
  const [pops, setPops] = useState<Pop[]>([]);
  const [nasList, setNasList] = useState<Nas[]>([]);
  const [loadingLists, setLoadingLists] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [installAddress, setInstallAddress] = useState<InstallAddressForm>(emptyInstallAddressForm);
  const [skipAutoBilling, setSkipAutoBilling] = useState(false);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      setError('');
      setSaving(false);
      return;
    }

    // Preenche o formulario so na abertura — evita apagar MAC digitado se o pai re-renderizar
    if (!wasOpen.current) {
      wasOpen.current = true;
      setType(contract.type || 'residencial');
      setPrice(contract.price != null && contract.price !== '' ? String(contract.price) : '');
      setPaymentType(contract.payment_type || contract.payment_method || 'boleto');
      setDueDay(contract.due_day != null ? String(contract.due_day) : '10');
      setStartDate(toDateInput(contract.start_date));
      setPopId(contract.pop_id ? String(contract.pop_id) : '');
      setNasId(contract.nas_id ? String(contract.nas_id) : '');
      setInstallAddress(installAddressFormFromContract(contract as Record<string, unknown>));
      setSkipAutoBilling(Number(contract.skip_auto_billing) === 1 || contract.skip_auto_billing === true);
    }

    let cancelled = false;
    const initialPop = contract.pop_id ? String(contract.pop_id) : '';
    setLoadingLists(true);
    getPops()
      .then(async (r) => {
        if (cancelled) return;
        const list = Array.isArray(r.data) ? r.data : [];
        setPops(list);
        const popForNas = popId || initialPop;
        if (popForNas) {
          try {
            const nasRes = await api.get(`/isp/nas/by-pop/${popForNas}`);
            if (!cancelled) setNasList(Array.isArray(nasRes.data) ? nasRes.data : []);
          } catch {
            if (!cancelled) setNasList([]);
          }
        } else if (!cancelled) {
          setNasList([]);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPops([]);
          setNasList([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLists(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- init so na abertura
  }, [open]);

  const handlePopChange = async (nextPopId: string) => {
    setPopId(nextPopId);
    setNasId('');
    if (!nextPopId) {
      setNasList([]);
      return;
    }
    try {
      const r = await api.get(`/isp/nas/by-pop/${nextPopId}`);
      setNasList(Array.isArray(r.data) ? r.data : []);
    } catch {
      setNasList([]);
    }
  };

  const handleSave = async () => {
    setError('');
    const due = Number(dueDay);
    if (!dueDayOptions.includes(due)) {
      setError(`Dia de vencimento nao liberado. Dias permitidos: ${allowedDueDays.join(', ')}.`);
      return;
    }
    if (!TYPE_OPTIONS.some((o) => o.value === type)) {
      setError('Tipo de contrato invalido.');
      return;
    }
    if (paymentType !== 'boleto' && paymentType !== 'carne') {
      setError('Tipo de pagamento invalido.');
      return;
    }
    if (!startDate) {
      setError('Data de inicio e obrigatoria.');
      return;
    }
    const installError = validateInstallAddressForm(installAddress);
    if (installError) {
      setError(installError);
      return;
    }

    const payload: Record<string, unknown> = {
      type,
      paymentType,
      dueDay: due,
      startDate,
      skipAutoBilling,
      ...installAddressToUpdatePayload(installAddress),
    };

    if (popId) payload.popId = Number(popId);
    if (nasId) payload.nasId = Number(nasId);

    if (price !== '') {
      const n = Number(price);
      if (Number.isNaN(n) || n < 0) {
        setError('Valor invalido.');
        return;
      }
      payload.price = n;
    }

    setSaving(true);
    try {
      await updateContract(String(contractId), payload);
      onSaved();
      onClose();
    } catch (e: any) {
      setError(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-800 dark:bg-[#111111]">
        <h3 className="mb-1 text-lg font-semibold text-gray-900 dark:text-gray-100">
          Alterar Contrato
        </h3>
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
          Edite os dados gerais do servico. Portador, login PPPoE e troca de plano permanecem nos fluxos atuais.
        </p>

        {loadingLists ? (
          <div className="flex items-center gap-2 py-8 text-sm text-gray-500">
            <Loader2 size={16} className="animate-spin" />
            Carregando POP e NAS...
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium">Tipo</label>
              <select value={type} onChange={(e) => setType(e.target.value)} className={inp}>
                {TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Valor (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className={inp}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Tipo de Pagamento</label>
              <select
                value={paymentType}
                onChange={(e) => setPaymentType(e.target.value)}
                className={inp}
              >
                <option value="boleto">Boleto</option>
                <option value="carne">Carne</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Dia de Vencimento</label>
              <select value={dueDay} onChange={(e) => setDueDay(e.target.value)} className={inp}>
                {dueDayOptions.map((d) => (
                  <option key={d} value={String(d)}>
                    Dia {d}
                    {d === currentDueDay && !allowedDueDays.includes(d) ? ' (atual)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Data Inicio *</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inp}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">POP</label>
              <select
                value={popId}
                onChange={(e) => handlePopChange(e.target.value)}
                className={inp}
              >
                <option value="">Selecione...</option>
                {pops.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">NAS</label>
              <select
                value={nasId}
                onChange={(e) => setNasId(e.target.value)}
                disabled={!popId}
                className={inp}
              >
                <option value="">
                  {popId ? 'Selecione...' : 'Selecione um POP primeiro'}
                </option>
                {nasList.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="mt-4 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={skipAutoBilling}
              onChange={(e) => setSkipAutoBilling(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-gray-300 text-[#DC2626] focus:ring-[#DC2626]"
            />
            <span>
              <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">
                Nao cobrar / Nao suspender este contrato
              </span>
              <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                Bloqueia geracao de fatura (automatica ou manual) e suspensao automatica por atraso. Use para contratos de cortesia, funcionarios ou parcerias.
              </span>
            </span>
          </label>
        </div>

        <div className="mt-4">
          <ContractInstallAddressSection
            value={installAddress}
            onChange={setInstallAddress}
            inputClass={inp}
          />
        </div>

        {error && (
          <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loadingLists}
            className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {saving ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 size={14} className="animate-spin" />
                Salvando...
              </span>
            ) : (
              'Salvar'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
