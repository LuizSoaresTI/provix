'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Trash2, Wifi } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { getPops } from '@/lib/isp-api';
import {
  CpeManager,
  CpeManagerInput,
  DEFAULT_USERNAME_PATHS,
  createCpeManager,
  listCpeManagers,
  removeCpeManager,
  testCpeManager,
  testSavedCpeManager,
  updateCpeManager,
} from '@/lib/cpe-managers';

type PopOption = { id: number; name: string; is_active?: number | boolean };

type FormState = {
  description: string;
  url: string;
  token: string;
  username_paths: string;
  debug: boolean;
  show_wifi_password: boolean;
  portal_enabled: boolean;
  portal_wifi: boolean;
  portal_dns: boolean;
  portal_ping: boolean;
  portal_speedtest: boolean;
  filter_by_pop: boolean;
  is_active: boolean;
  pop_ids: number[];
};

const emptyForm = (): FormState => ({
  description: '',
  url: '',
  token: '',
  username_paths: DEFAULT_USERNAME_PATHS.join('\n'),
  debug: false,
  show_wifi_password: false,
  portal_enabled: false,
  portal_wifi: false,
  portal_dns: false,
  portal_ping: false,
  portal_speedtest: false,
  filter_by_pop: false,
  is_active: true,
  pop_ids: [],
});

const inputClass =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900';

function errorMessage(error: unknown, fallback: string) {
  const data = (error as { response?: { data?: { message?: string | string[] } } })?.response?.data;
  if (Array.isArray(data?.message)) return data.message.join(' ');
  return data?.message || fallback;
}

export default function Tr069Page() {
  const [rows, setRows] = useState<CpeManager[]>([]);
  const [pops, setPops] = useState<PopOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<CpeManager | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [managers, popList] = await Promise.all([listCpeManagers(), getPops()]);
      setRows(Array.isArray(managers.data) ? managers.data : []);
      const list = Array.isArray(popList.data) ? popList.data : [];
      setPops(
        list
          .filter((pop: PopOption) => pop.is_active === undefined || Boolean(pop.is_active))
          .map((pop: PopOption) => ({ id: Number(pop.id), name: pop.name })),
      );
    } catch (e) {
      setError(errorMessage(e, 'Erro ao carregar as integracoes TR-069'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm());
    setNotice('');
    setFormOpen(true);
  };

  const openEdit = (row: CpeManager) => {
    setEditing(row);
    setForm({
      description: row.description,
      url: row.url,
      token: '',
      username_paths: row.username_paths.join('\n'),
      debug: row.debug,
      show_wifi_password: row.show_wifi_password,
      portal_enabled: row.portal_enabled,
      portal_wifi: row.portal_wifi,
      portal_dns: row.portal_dns,
      portal_ping: row.portal_ping,
      portal_speedtest: row.portal_speedtest,
      filter_by_pop: row.filter_by_pop,
      is_active: row.is_active,
      pop_ids: row.pop_ids,
    });
    setNotice('');
    setFormOpen(true);
  };

  const payload = (): CpeManagerInput => ({
    vendor: 'genieacs',
    description: form.description.trim(),
    url: form.url.trim(),
    token: form.token.trim() || undefined,
    username_paths: form.username_paths
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    debug: form.debug,
    show_wifi_password: form.show_wifi_password,
    portal_enabled: form.portal_enabled,
    portal_wifi: form.portal_wifi,
    portal_dns: form.portal_dns,
    portal_ping: form.portal_ping,
    portal_speedtest: form.portal_speedtest,
    filter_by_pop: form.filter_by_pop,
    is_active: form.is_active,
    pop_ids: form.filter_by_pop ? form.pop_ids : [],
  });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const body = payload();
      if (editing) await updateCpeManager(editing.id, body);
      else await createCpeManager(body);
      setFormOpen(false);
      setNotice(editing ? 'Integracao atualizada.' : 'Integracao cadastrada.');
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Erro ao salvar a integracao'));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    setError('');
    setNotice('');
    try {
      const result = editing && !form.token.trim()
        ? await testSavedCpeManager(editing.id)
        : await testCpeManager(form.url.trim(), form.token.trim());
      setNotice(result.data.message);
      if (!result.data.ok) setError(result.data.message);
    } catch (e) {
      setError(errorMessage(e, 'Erro ao testar a conexao'));
    } finally {
      setTesting(false);
    }
  };

  const remove = async (row: CpeManager) => {
    if (!window.confirm(`Remover a integracao ${row.description}?`)) return;
    setRemovingId(row.id);
    setError('');
    try {
      await removeCpeManager(row.id);
      if (editing?.id === row.id) setFormOpen(false);
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Erro ao remover a integracao'));
    } finally {
      setRemovingId(null);
    }
  };

  const togglePop = (id: number) => {
    setForm((current) => ({
      ...current,
      pop_ids: current.pop_ids.includes(id)
        ? current.pop_ids.filter((item) => item !== id)
        : [...current.pop_ids, id],
    }));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        avatar="TR"
        title="TR-069"
        subtitle="Integracao com o GenieACS. A troca de Wi-Fi fica para a proxima etapa."
        actions={
          <button type="button" onClick={openNew} className="btn-primary inline-flex items-center gap-2">
            <Plus size={16} />
            Nova integracao
          </button>
        }
      />

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      )}
      {notice && !error && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          {notice}
        </p>
      )}

      <div className="provix-card overflow-x-auto">
        {loading ? (
          <div className="flex items-center gap-2 p-6 text-sm text-[var(--muted-foreground)]">
            <Loader2 size={16} className="animate-spin" />
            Carregando
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center text-sm text-[var(--muted-foreground)]">
            <Wifi size={28} />
            Nenhuma integracao GenieACS cadastrada.
          </div>
        ) : (
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                <th>Descricao</th>
                <th>URL</th>
                <th>POPs</th>
                <th>Status</th>
                <th>Acoes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="font-medium">{row.description}</td>
                  <td className="max-w-xs truncate font-mono text-xs">{row.url}</td>
                  <td>{row.filter_by_pop ? `${row.pop_ids.length} selecionados` : 'Todos'}</td>
                  <td>
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-medium ${
                        row.is_active
                          ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                          : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
                      }`}
                    >
                      {row.is_active ? 'Ativa' : 'Inativa'}
                    </span>
                  </td>
                  <td className="space-x-2 whitespace-nowrap">
                    <button type="button" onClick={() => openEdit(row)} className="text-xs text-primary">
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(row)}
                      disabled={removingId === row.id}
                      className="inline-flex items-center gap-1 text-xs text-red-600 disabled:opacity-40"
                    >
                      <Trash2 size={12} />
                      Remover
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {formOpen && (
        <form onSubmit={save} className="provix-card space-y-4 p-4">
          <h2 className="text-base font-semibold">
            {editing ? 'Editar integracao' : 'Nova integracao'}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm">
              Tipo
              <input className={`${inputClass} mt-1`} value="GenieACS (TR-069)" disabled />
            </label>
            <label className="block text-sm">
              Descricao
              <input
                className={`${inputClass} mt-1`}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                required
                minLength={3}
                maxLength={200}
              />
            </label>
            <label className="block text-sm">
              URL da NBI
              <input
                className={`${inputClass} mt-1`}
                value={form.url}
                onChange={(event) => setForm({ ...form, url: event.target.value })}
                placeholder="http://host:7557"
                required
              />
            </label>
            <label className="block text-sm">
              Token
              <input
                type="password"
                className={`${inputClass} mt-1`}
                value={form.token}
                onChange={(event) => setForm({ ...form, token: event.target.value })}
                placeholder={editing?.token_set ? 'Em branco mantem o token atual' : 'Opcional'}
                autoComplete="new-password"
              />
            </label>
          </div>
          <label className="block text-sm">
            Caminhos do login PPPoE
            <textarea
              className={`${inputClass} mt-1 font-mono text-xs`}
              rows={8}
              value={form.username_paths}
              onChange={(event) => setForm({ ...form, username_paths: event.target.value })}
              required
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <Check label="Debug" checked={form.debug} onChange={(debug) => setForm({ ...form, debug })} />
            <Check label="Exibir senha do Wi-Fi" checked={form.show_wifi_password} onChange={(show_wifi_password) => setForm({ ...form, show_wifi_password })} />
            <Check label="Central do assinante" checked={form.portal_enabled} onChange={(portal_enabled) => setForm({ ...form, portal_enabled })} />
            <Check label="Central definir Wi-Fi" checked={form.portal_wifi} onChange={(portal_wifi) => setForm({ ...form, portal_wifi })} />
            <Check label="Central definir DNS" checked={form.portal_dns} onChange={(portal_dns) => setForm({ ...form, portal_dns })} />
            <Check label="Central opcao ping" checked={form.portal_ping} onChange={(portal_ping) => setForm({ ...form, portal_ping })} />
            <Check label="Central opcao speedtest" checked={form.portal_speedtest} onChange={(portal_speedtest) => setForm({ ...form, portal_speedtest })} />
            <Check label="Filtrar por POP" checked={form.filter_by_pop} onChange={(filter_by_pop) => setForm({ ...form, filter_by_pop })} />
            <Check label="Ativo" checked={form.is_active} onChange={(is_active) => setForm({ ...form, is_active })} />
          </div>
          {form.filter_by_pop && (
            <div>
              <p className="mb-2 text-sm">POPs</p>
              <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-gray-200 p-3 dark:border-gray-700 sm:grid-cols-2">
                {pops.map((pop) => (
                  <label key={pop.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.pop_ids.includes(pop.id)}
                      onChange={() => togglePop(pop.id)}
                    />
                    {pop.name}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-2">
              {saving && <Loader2 size={14} className="animate-spin" />}
              Salvar
            </button>
            <button type="button" onClick={test} disabled={testing || !form.url.trim()} className="rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-40 dark:border-gray-600">
              {testing ? 'Testando...' : 'Testar conexao'}
            </button>
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600">
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}
