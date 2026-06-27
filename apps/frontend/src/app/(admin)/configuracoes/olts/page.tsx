'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, RefreshCw, Server } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AuthorizedOnusSection from '@/components/olt/AuthorizedOnusSection';
import { createOlt, getOlts, getOlt, testOltConnection, updateOlt } from '@/lib/olt-api';

type OltRow = {
  id: number;
  name: string;
  model?: string;
  ip_address: string;
  ssh_port: number;
  username: string;
  active: number;
  template_count?: number;
  default_vlan?: number | null;
  default_lineprofile?: string | null;
  default_srvprofile?: string | null;
};

function OltsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') === 'onus' ? 'onus' : 'olts';
  const filterOltFromUrl = searchParams.get('olt_id') || '';

  const [olts, setOlts] = useState<OltRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState('');

  const [form, setForm] = useState({
    name: '',
    model: '',
    ip_address: '',
    ssh_port: 22,
    username: '',
    password: '',
    enable_password: '',
    default_vlan: '' as number | '',
    default_lineprofile: '',
    default_srvprofile: '',
  });

  const setTab = (tab: 'olts' | 'onus', oltId?: number) => {
    const params = new URLSearchParams();
    if (tab === 'onus') params.set('tab', 'onus');
    if (oltId) params.set('olt_id', String(oltId));
    const qs = params.toString();
    router.push(`/configuracoes/olts${qs ? `?${qs}` : ''}`);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getOlts();
      setOlts(Array.isArray(data) ? data : []);
    } catch {
      setOlts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditId(null);
    setForm({
      name: '',
      model: '',
      ip_address: '',
      ssh_port: 22,
      username: '',
      password: '',
      enable_password: '',
      default_vlan: '',
      default_lineprofile: '',
      default_srvprofile: '',
    });
    setTestResult('');
    setFormOpen(true);
  };

  const openEdit = async (id: number) => {
    try {
      const { data } = await getOlt(id);
      setEditId(id);
      setForm({
        name: data.name || '',
        model: data.model || '',
        ip_address: data.ip_address || '',
        ssh_port: data.ssh_port || 22,
        username: data.username || '',
        password: data.password || '',
        enable_password: data.enable_password || '',
        default_vlan: data.default_vlan ?? '',
        default_lineprofile: data.default_lineprofile || '',
        default_srvprofile: data.default_srvprofile || '',
      });
      setTestResult('');
      setFormOpen(true);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao carregar OLT');
    }
  };

  const handleSave = async () => {
    if (!form.name || !form.ip_address || !form.username || (!editId && !form.password)) {
      alert('Preencha nome, IP, usuario e senha');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        ...form,
        default_vlan: form.default_vlan === '' ? null : form.default_vlan,
        default_lineprofile: form.default_lineprofile || null,
        default_srvprofile: form.default_srvprofile || null,
      };
      if (editId && !form.password) delete payload.password;
      if (editId) await updateOlt(editId, payload);
      else await createOlt(payload);
      setFormOpen(false);
      await load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao salvar OLT');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (id?: number) => {
    const targetId = id ?? editId;
    if (!targetId) {
      alert('Salve a OLT antes de testar a conexao');
      return;
    }
    const fromModal = formOpen && editId === targetId;
    setTestingId(targetId);
    if (fromModal) setTestResult('');
    try {
      const { data } = await testOltConnection(targetId);
      const message = data.connected
        ? `Conexao OK${data.output ? `\n\n${data.output}` : ''}`
        : data.error || 'Falha na conexao';
      if (fromModal) {
        setTestResult(message);
      } else {
        alert(data.connected ? `Conexao OK\n\n${data.output || ''}` : `Falha: ${data.error || 'conexao recusada'}`);
      }
    } catch (e: any) {
      const errMsg = e.response?.data?.message || 'Erro ao testar conexao';
      if (fromModal) {
        setTestResult(errMsg);
      } else {
        alert(errMsg);
      }
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Server size={24} className="text-[#DC2626]" />
            OLTs Cadastradas
          </h1>
          <p className="text-gray-500 text-sm mt-1">Integracao Huawei GPON via SSH</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('onus')}
            className="px-4 py-2 text-sm rounded-lg border"
            style={{
              background: activeTab === 'onus' ? '#dcfce7' : '#f0fdf4',
              color: '#16a34a',
              borderColor: '#86efac',
            }}
          >
            ONU Autorizadas
          </button>
          <Link
            href="/configuracoes/olts/templates"
            className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            Templates
          </Link>
          {activeTab === 'olts' && (
            <button
              type="button"
              onClick={openNew}
              className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] text-white rounded-lg text-sm hover:bg-red-700"
            >
              <Plus size={16} />
              Nova OLT
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2 mb-4 mt-4">
        <button
          type="button"
          onClick={() => setTab('olts')}
          className={`px-3 py-1.5 text-sm rounded-lg border ${
            activeTab === 'olts'
              ? 'bg-[#DC2626] text-white border-[#DC2626]'
              : 'border-gray-200 dark:border-gray-700 text-gray-600'
          }`}
        >
          OLTs
        </button>
        <button
          type="button"
          onClick={() => setTab('onus')}
          className={`px-3 py-1.5 text-sm rounded-lg border ${
            activeTab === 'onus'
              ? 'bg-[#16a34a] text-white border-[#16a34a]'
              : 'border-gray-200 dark:border-gray-700 text-gray-600'
          }`}
        >
          ONU Autorizadas
        </button>
      </div>

      {activeTab === 'onus' ? (
        <AuthorizedOnusSection initialFilterOlt={filterOltFromUrl} />
      ) : (
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="animate-spin text-gray-400" />
            </div>
          ) : olts.length === 0 ? (
            <p className="text-center text-gray-500 py-12">Nenhuma OLT cadastrada</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 text-left text-gray-500">
                    <th className="p-3">Nome</th>
                    <th className="p-3">Modelo</th>
                    <th className="p-3">IP</th>
                    <th className="p-3">Templates</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Acoes</th>
                  </tr>
                </thead>
                <tbody>
                  {olts.map((olt) => (
                    <tr key={olt.id} className="border-b border-gray-100 dark:border-gray-800 last:border-0">
                      <td className="p-3 font-medium">{olt.name}</td>
                      <td className="p-3">{olt.model || '—'}</td>
                      <td className="p-3 font-mono text-xs">
                        {olt.ip_address}:{olt.ssh_port}
                      </td>
                      <td className="p-3">{olt.template_count ?? 0}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-xs ${
                            olt.active
                              ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {olt.active ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="p-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(olt.id)}
                          className="text-[#DC2626] hover:underline text-xs"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTest(olt.id)}
                          disabled={testingId === olt.id}
                          className="text-gray-600 hover:underline text-xs disabled:opacity-50"
                        >
                          {testingId === olt.id ? 'Testando...' : 'Testar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTab('onus', olt.id)}
                          className="text-xs px-2 py-1 rounded"
                          style={{
                            background: '#dcfce7',
                            color: '#16a34a',
                            border: '0.5px solid #86efac',
                          }}
                        >
                          ONUs
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-lg p-6 border border-gray-200 dark:border-gray-800 max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-semibold mb-4">{editId ? 'Editar OLT' : 'Nova OLT'}</h2>
            <form
              id="olt-edit-form"
              onSubmit={(e) => {
                e.preventDefault();
                handleSave();
              }}
              className="grid grid-cols-2 gap-3 text-sm"
              autoComplete="off"
            >
              <div className="col-span-2">
                <label className="block text-gray-500 mb-1">Nome *</label>
                <input
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Modelo</label>
                <input
                  placeholder="MA5608T"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Porta SSH</label>
                <input
                  type="number"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.ssh_port}
                  onChange={(e) => setForm({ ...form, ssh_port: +e.target.value })}
                />
              </div>
              <div className="col-span-2">
                <label className="block text-gray-500 mb-1">IP *</label>
                <input
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700 font-mono"
                  value={form.ip_address}
                  onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Usuario *</label>
                <input
                  name="olt-username"
                  autoComplete="username"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Senha {editId ? '(vazio = manter)' : '*'}</label>
                <input
                  type="password"
                  name="olt-password"
                  autoComplete="new-password"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <div className="col-span-2">
                <label className="block text-gray-500 mb-1">Senha Enable (opcional)</label>
                <input
                  type="password"
                  name="olt-enable-password"
                  autoComplete="new-password"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.enable_password}
                  onChange={(e) => setForm({ ...form, enable_password: e.target.value })}
                />
              </div>

              <div className="col-span-2" style={{ borderTop: '0.5px solid #e5e7eb', paddingTop: '14px', marginTop: '4px' }}>
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 500,
                    color: '#9ca3af',
                    textTransform: 'uppercase',
                    letterSpacing: '0.6px',
                    marginBottom: '12px',
                  }}
                >
                  Valores Padrao de Provisionamento
                </div>
              </div>

              <div>
                <label className="block text-gray-500 mb-1">VLAN Padrao</label>
                <input
                  type="number"
                  placeholder="Ex: 1001"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.default_vlan}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      default_vlan: e.target.value === '' ? '' : +e.target.value,
                    })
                  }
                />
                <span style={{ fontSize: '11px', color: '#9ca3af' }}>
                  VLAN usada no provisionamento da ONU
                </span>
              </div>

              <div>
                <label className="block text-gray-500 mb-1">Line Profile Padrao</label>
                <input
                  type="text"
                  placeholder="Ex: 10"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.default_lineprofile}
                  onChange={(e) => setForm({ ...form, default_lineprofile: e.target.value })}
                />
                <span style={{ fontSize: '11px', color: '#9ca3af' }}>
                  Line Profile padrao para novas ONUs
                </span>
              </div>

              <div className="col-span-2">
                <label className="block text-gray-500 mb-1">Srv Profile Padrao</label>
                <input
                  type="text"
                  placeholder="Ex: 10"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.default_srvprofile}
                  onChange={(e) => setForm({ ...form, default_srvprofile: e.target.value })}
                />
                <span style={{ fontSize: '11px', color: '#9ca3af' }}>
                  Srv Profile padrao para novas ONUs
                </span>
              </div>
            </form>
            {testResult && (
              <pre className="mt-3 p-2 bg-gray-50 dark:bg-[#0a0a0a] rounded text-xs font-mono max-h-24 overflow-auto whitespace-pre-wrap">
                {testResult}
              </pre>
            )}
            <div className="flex justify-end gap-2 mt-6">
              <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm border rounded-lg">
                Cancelar
              </button>
              {editId && (
                <button
                  type="button"
                  onClick={() => handleTest()}
                  disabled={testingId === editId}
                  className="flex items-center gap-1 px-4 py-2 text-sm border rounded-lg disabled:opacity-50"
                >
                  <RefreshCw size={14} className={testingId === editId ? 'animate-spin' : ''} />
                  {testingId === editId ? 'Testando...' : 'Testar'}
                </button>
              )}
              <button
                type="submit"
                form="olt-edit-form"
                disabled={saving}
                className="px-4 py-2 text-sm bg-[#DC2626] text-white rounded-lg disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OltsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Loader2 className="animate-spin text-gray-400" />
        </div>
      }
    >
      <OltsPageContent />
    </Suspense>
  );
}
