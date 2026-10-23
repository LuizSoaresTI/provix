'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getNasList, getPops } from '@/lib/network-api';
import api from '@/lib/api';
import {
  MaintenancePayload,
  SEVERITY_OPTIONS,
  STATUS_OPTIONS,
  createNetworkMaintenance,
  getNetworkMaintenance,
  updateNetworkMaintenance,
} from '@/lib/network-maintenances';

type Option = { id: number; label: string };

type FormState = {
  description: string;
  startsAt: string;
  endsAt: string;
  notes: string;
  centralText: string;
  uraText: string;
  sendSms: boolean;
  isActive: boolean;
  severity: number;
  status: number;
  popIds: number[];
  nasIds: number[];
  oltIds: number[];
};

const inputClass =
  'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

function localInput(value?: string) {
  if (!value) return '';
  return value.replace(' ', 'T').slice(0, 16);
}

function defaultWindow() {
  const start = new Date();
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = (date: Date) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return { startsAt: stamp(start), endsAt: stamp(end) };
}

function emptyForm(): FormState {
  const window = defaultWindow();
  return {
    description: '',
    startsAt: window.startsAt,
    endsAt: window.endsAt,
    notes: '',
    centralText: '',
    uraText: '',
    sendSms: false,
    isActive: true,
    severity: 0,
    status: 0,
    popIds: [],
    nasIds: [],
    oltIds: [],
  };
}

function Picker({
  label,
  hint,
  options,
  selected,
  onChange,
}: {
  label: string;
  hint: string;
  options: Option[];
  selected: number[];
  onChange: (ids: number[]) => void;
}) {
  const [filter, setFilter] = useState('');
  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase();
    if (!term) return options;
    return options.filter((item) => item.label.toLowerCase().includes(term));
  }, [filter, options]);

  const toggle = (id: number) => {
    onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3">
        <label className="text-sm font-medium">{label}</label>
        <span className="text-xs text-gray-500">{selected.length} escolhido(s)</span>
      </div>
      <p className="mb-2 text-xs text-gray-500">{hint}</p>
      <input
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder="Filtrar"
        className={`${inputClass} mb-2`}
      />
      <div className="max-h-48 space-y-1 overflow-auto rounded-lg border border-gray-200 p-2 dark:border-gray-700">
        {visible.length === 0 ? (
          <p className="px-1 py-2 text-xs text-gray-500">Nenhum item</p>
        ) : (
          visible.map((item) => (
            <label key={item.id} className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-sm hover:bg-gray-50 dark:hover:bg-gray-800">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={selected.includes(item.id)}
                onChange={() => toggle(item.id)}
              />
              <span>{item.label}</span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}

export default function MaintenanceForm({ maintenanceId }: { maintenanceId?: number }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [pops, setPops] = useState<Option[]>([]);
  const [nas, setNas] = useState<Option[]>([]);
  const [olts, setOlts] = useState<Option[]>([]);
  const [loading, setLoading] = useState(Boolean(maintenanceId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getPops()
      .then((response) =>
        setPops(
          (response.data || []).map((item: { id: number; name: string }) => ({
            id: Number(item.id),
            label: item.name,
          })),
        ),
      )
      .catch(() => {});
    getNasList()
      .then((response) =>
        setNas(
          (response.data || []).map((item: { id: number; name: string }) => ({
            id: Number(item.id),
            label: item.name,
          })),
        ),
      )
      .catch(() => {});
    api
      .get('/isp/olts')
      .then((response) =>
        setOlts(
          (response.data || []).map((item: { id: number; name: string; ip_address?: string }) => ({
            id: Number(item.id),
            label: item.ip_address ? `${item.name} - ${item.ip_address}` : item.name,
          })),
        ),
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!maintenanceId) return;
    getNetworkMaintenance(maintenanceId)
      .then((response) => {
        const row = response.data;
        setForm({
          description: row.description || '',
          startsAt: localInput(row.starts_at),
          endsAt: localInput(row.ends_at),
          notes: row.notes || '',
          centralText: row.central_message || '',
          uraText: row.ura_message || '',
          sendSms: Boolean(row.send_sms),
          isActive: Boolean(row.is_active),
          severity: Number(row.severity || 0),
          status: Number(row.status || 0),
          popIds: row.pop_ids || [],
          nasIds: row.nas_ids || [],
          oltIds: row.olt_ids || [],
        });
      })
      .catch(() => setError('Nao foi possivel carregar a manutencao'))
      .finally(() => setLoading(false));
  }, [maintenanceId]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const payload: MaintenancePayload = {
      ...form,
      severity: Number(form.severity),
      status: Number(form.status),
    };
    try {
      if (maintenanceId) await updateNetworkMaintenance(maintenanceId, payload);
      else await createNetworkMaintenance(payload);
      router.push('/rede/manutencoes');
    } catch (err: any) {
      const message = err?.response?.data?.message;
      setError(Array.isArray(message) ? message.join(' ') : message || 'Nao foi possivel salvar');
      setSaving(false);
    }
  };

  if (loading) return <div className="h-32 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />;

  return (
    <form onSubmit={submit} className="max-w-3xl space-y-4">
      <div>
        <label className="mb-1 block text-sm font-medium">Descricao *</label>
        <input
          required
          maxLength={200}
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
          className={inputClass}
        />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium">Data inicial *</label>
          <input
            required
            type="datetime-local"
            value={form.startsAt}
            onChange={(event) => setForm({ ...form, startsAt: event.target.value })}
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Data final *</label>
          <input
            required
            type="datetime-local"
            value={form.endsAt}
            onChange={(event) => setForm({ ...form, endsAt: event.target.value })}
            className={inputClass}
          />
        </div>
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Observacoes</label>
        <textarea
          rows={4}
          value={form.notes}
          onChange={(event) => setForm({ ...form, notes: event.target.value })}
          className={inputClass}
        />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Mensagem da central</label>
        <textarea
          rows={6}
          value={form.centralText}
          onChange={(event) => setForm({ ...form, centralText: event.target.value })}
          className={inputClass}
        />
        <p className="mt-1 text-xs text-gray-500">Texto exibido na central do assinante durante o periodo.</p>
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Mensagem da URA</label>
        <textarea
          rows={6}
          value={form.uraText}
          onChange={(event) => setForm({ ...form, uraText: event.target.value })}
          className={inputClass}
        />
        <p className="mt-1 text-xs text-gray-500">Texto devolvido na API para URA e integracoes.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium">Nivel de severidade *</label>
          <select
            value={form.severity}
            onChange={(event) => setForm({ ...form, severity: Number(event.target.value) })}
            className={inputClass}
          >
            {SEVERITY_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Status *</label>
          <select
            value={form.status}
            onChange={(event) => setForm({ ...form, status: Number(event.target.value) })}
            className={inputClass}
          >
            {STATUS_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={form.isActive}
          onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
        />
        Ativa
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={form.sendSms}
          onChange={(event) => setForm({ ...form, sendSms: event.target.checked })}
        />
        <span>
          Marcar envio de SMS
          <span className="mt-1 block text-xs text-gray-500">
            O aviso fica registrado. O disparo automatico ainda nao sai nesta versao.
          </span>
        </span>
      </label>
      <Picker
        label="POPs"
        hint="Sem POP, NAS e OLT, o aviso vale para toda a rede."
        options={pops}
        selected={form.popIds}
        onChange={(popIds) => setForm({ ...form, popIds })}
      />
      <Picker
        label="NAS"
        hint="Contratos ligados a um NAS escolhido recebem o aviso."
        options={nas}
        selected={form.nasIds}
        onChange={(nasIds) => setForm({ ...form, nasIds })}
      />
      <Picker
        label="OLTs"
        hint="Entra o contrato que tem ONU nessa OLT."
        options={olts}
        selected={form.oltIds}
        onChange={(oltIds) => setForm({ ...form, oltIds })}
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3 pt-2">
        <button
          type="button"
          onClick={() => router.push('/rede/manutencoes')}
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          Salvar
        </button>
      </div>
    </form>
  );
}
