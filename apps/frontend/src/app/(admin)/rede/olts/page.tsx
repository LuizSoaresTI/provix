'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Plus, RefreshCw, Server, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AuthorizedOnusSection from '@/components/olt/AuthorizedOnusSection';
import { createOlt, deleteOlt, getOlts, getOlt, testOltConnection, updateOlt, listParksPortProfiles, createParksPortProfile, updateParksPortProfile, removeParksPortProfile } from '@/lib/olt-api';

type OltRow = {
  id: number;
  name: string;
  model?: string;
  ip_address: string;
  ssh_port: number;
  access_protocol?: 'ssh' | 'telnet';
  username: string;
  active: number;
  vendor?: 'huawei' | 'parks' | 'zte' | '2flex' | 'cdata' | 'hioso';
  template_count?: number;
  default_vlan?: number | null;
  default_lineprofile?: string | null;
  default_srvprofile?: string | null;
  default_gemport?: number | null;
  tr069_profile_id?: number | null;
  wan_profile_id?: number | null;
};

type ParksPortProfile = {
  id: number;
  olt_id: number;
  gpon_port: number;
  mode: 'bridge' | 'router';
  vlan: number;
  flow_profile: string;
  vlan_translation_profile?: string | null;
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
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState('');

  const [form, setForm] = useState({
    name: '',
    model: '',
    vendor: 'huawei' as 'huawei' | 'parks' | 'zte' | '2flex' | 'cdata' | 'hioso',
    ip_address: '',
    ssh_port: 22,
    access_protocol: 'ssh' as 'ssh' | 'telnet',
    username: '',
    password: '',
    enable_password: '',
    default_vlan: '' as number | '',
    default_lineprofile: '',
    default_srvprofile: '',
    default_gemport: '' as number | '',
    tr069_profile_id: '' as number | '',
    wan_profile_id: '' as number | '',
    snmp_community: '',
    snmp_port: 161,
    snmp_version: '2c' as '1' | '2c',
    monitor_enabled: true,
    pon_standard: 'gpon' as 'gpon' | 'epon',
  });

  const [parksProfiles, setParksProfiles] = useState<ParksPortProfile[]>([]);
  const [parksProfilesLoading, setParksProfilesLoading] = useState(false);
  const [profileFormOpen, setProfileFormOpen] = useState(false);
  const [profileEditId, setProfileEditId] = useState<number | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileForm, setProfileForm] = useState({
    gpon_port: 1,
    mode: 'bridge' as 'bridge' | 'router',
    vlan: 100,
    flow_profile: '',
    vlan_translation_profile: '',
  });

  const setTab = (tab: 'olts' | 'onus', oltId?: number) => {
    const params = new URLSearchParams();
    if (tab === 'onus') params.set('tab', 'onus');
    if (oltId) params.set('olt_id', String(oltId));
    const qs = params.toString();
    router.push(`/rede/olts${qs ? `?${qs}` : ''}`);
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

  const loadParksProfiles = useCallback(async (oltId: number) => {
    setParksProfilesLoading(true);
    try {
      const { data } = await listParksPortProfiles(oltId);
      setParksProfiles(Array.isArray(data) ? data : []);
    } catch {
      setParksProfiles([]);
    } finally {
      setParksProfilesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (formOpen && editId && form.vendor === 'parks') {
      loadParksProfiles(editId);
    } else if (!formOpen) {
      setParksProfiles([]);
    }
  }, [formOpen, editId, form.vendor, loadParksProfiles]);

  const openNew = () => {
    setEditId(null);
    setForm({
      name: '',
      model: '',
      vendor: 'huawei',
      ip_address: '',
      ssh_port: 22,
      access_protocol: 'ssh' as 'ssh' | 'telnet',
      username: '',
      password: '',
      enable_password: '',
      default_vlan: '',
      default_lineprofile: '',
      default_srvprofile: '',
      default_gemport: '',
      tr069_profile_id: '',
      wan_profile_id: '',
      snmp_community: '',
      snmp_port: 161,
      snmp_version: '2c',
      monitor_enabled: true,
      pon_standard: 'gpon',
    });
    setParksProfiles([]);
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
        vendor:
          data.vendor === 'parks' ||
          data.vendor === 'zte' ||
          data.vendor === '2flex' ||
          data.vendor === 'cdata' ||
          data.vendor === 'hioso'
            ? data.vendor
            : 'huawei',
        ip_address: data.ip_address || '',
        ssh_port: data.ssh_port || 22,
        access_protocol: data.access_protocol === 'telnet' ? 'telnet' : 'ssh',
        username: data.username || '',
        password: data.password || '',
        enable_password: data.enable_password || '',
        default_vlan: data.default_vlan ?? '',
        default_lineprofile: data.default_lineprofile || '',
        default_srvprofile: data.default_srvprofile || '',
        default_gemport: data.default_gemport ?? '',
        tr069_profile_id: data.tr069_profile_id ?? '',
        wan_profile_id: data.wan_profile_id ?? '',
        snmp_community: data.snmp_community || '',
        snmp_port: data.snmp_port || 161,
        snmp_version: data.snmp_version === '1' ? '1' : '2c',
        monitor_enabled: data.monitor_enabled !== 0 && data.monitor_enabled !== false,
        pon_standard: data.pon_standard === 'epon' ? 'epon' : 'gpon',
      });
      setTestResult('');
      setFormOpen(true);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao carregar OLT');
    }
  };

  const editFromUrl = Number(searchParams.get('editar'));
  const openedOlt = useRef<number>();
  useEffect(() => {
    if (editFromUrl > 0 && editFromUrl !== openedOlt.current && olts.some(olt => Number(olt.id) === editFromUrl)) {
      openedOlt.current = editFromUrl;
      void openEdit(editFromUrl);
    }
  }, [editFromUrl, olts]);

  const openProfileForm = (profile?: ParksPortProfile) => {
    if (profile) {
      setProfileEditId(profile.id);
      setProfileForm({
        gpon_port: profile.gpon_port,
        mode: profile.mode,
        vlan: profile.vlan,
        flow_profile: profile.flow_profile,
        vlan_translation_profile: profile.vlan_translation_profile || '',
      });
    } else {
      setProfileEditId(null);
      setProfileForm({
        gpon_port: 1,
        mode: 'bridge',
        vlan: 100,
        flow_profile: '',
        vlan_translation_profile: '',
      });
    }
    setProfileFormOpen(true);
  };

  const handleSaveProfile = async () => {
    if (!editId) return;
    if (!profileForm.flow_profile.trim()) {
      alert('Informe o nome do perfil de flow');
      return;
    }
    if (profileForm.mode === 'bridge' && !profileForm.vlan_translation_profile.trim()) {
      alert('Informe o perfil de vlan-translation para modo Bridge');
      return;
    }
    setProfileSaving(true);
    try {
      const payload = {
        gpon_port: profileForm.gpon_port,
        mode: profileForm.mode,
        vlan: profileForm.vlan,
        flow_profile: profileForm.flow_profile.trim(),
        vlan_translation_profile:
          profileForm.mode === 'bridge' ? profileForm.vlan_translation_profile.trim() : null,
      };
      if (profileEditId) {
        await updateParksPortProfile(profileEditId, payload);
      } else {
        await createParksPortProfile(editId, payload);
      }
      setProfileFormOpen(false);
      await loadParksProfiles(editId);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao salvar perfil');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleDeleteProfile = async (id: number) => {
    if (!editId || !confirm('Remover este perfil de porta?')) return;
    try {
      await removeParksPortProfile(id);
      await loadParksProfiles(editId);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao remover perfil');
    }
  };

  const handleSave = async () => {
    if (!form.name || !form.ip_address || !form.username || (!editId && !form.password)) {
      alert('Preencha nome, IP, usuario e senha');
      return;
    }
    // IP deve ser IPv4/IPv6 — evita cadastrar a porta no campo IP (ex: 23101:23101).
    const ipOk =
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(form.ip_address.trim()) ||
      form.ip_address.trim().includes(':');
    if (!ipOk) {
      alert(
        'IP invalido. Informe o endereco da OLT (ex: 192.168.1.10) no campo IP e a porta Telnet/SSH no campo Porta.',
      );
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        ...form,
        default_vlan: form.default_vlan === '' ? null : form.default_vlan,
        default_lineprofile: form.default_lineprofile || null,
        default_srvprofile: form.default_srvprofile || null,
        default_gemport:
          form.vendor === 'huawei'
            ? form.default_gemport === ''
              ? null
              : form.default_gemport
            : undefined,
        tr069_profile_id:
          form.vendor === 'huawei'
            ? form.tr069_profile_id === ''
              ? null
              : form.tr069_profile_id
            : undefined,
        wan_profile_id:
          form.vendor === 'huawei'
            ? form.wan_profile_id === ''
              ? null
              : form.wan_profile_id
            : undefined,
        access_protocol: form.vendor === 'huawei' ? form.access_protocol : 'ssh',
        snmp_community: form.snmp_community.trim() || null,
        snmp_port: form.snmp_port || 161,
        monitor_enabled: form.monitor_enabled,
        pon_standard: form.vendor === 'cdata' ? form.pon_standard : 'gpon',
      };
      if (payload.default_gemport === undefined) delete payload.default_gemport;
      if (payload.tr069_profile_id === undefined) delete payload.tr069_profile_id;
      if (payload.wan_profile_id === undefined) delete payload.wan_profile_id;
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

  const handleDelete = async (olt: OltRow) => {
    if (
      !confirm(
        `Excluir a OLT "${olt.name}"?\n\nTemplates e perfis desta OLT tambem serao removidos. Esta acao nao pode ser desfeita.`,
      )
    ) {
      return;
    }
    setDeletingId(olt.id);
    try {
      await deleteOlt(olt.id);
      if (editId === olt.id) setFormOpen(false);
      await load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao excluir OLT');
    } finally {
      setDeletingId(null);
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
          <p className="text-gray-500 text-sm mt-1">
            {formOpen && form.vendor === 'parks'
              ? 'Integracao Parks GPON via Telnet'
              : formOpen && form.vendor === 'zte'
                ? 'Integracao ZTE C300/C600 via Telnet'
                : formOpen && form.vendor === '2flex'
                  ? 'Integracao 2Flex via Telnet (provisionamento pendente)'
                  : 'Integracao Huawei GPON via SSH'}
          </p>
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
            href="/rede/olts/templates"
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
        <div className="provix-table-wrap overflow-x-auto">
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="animate-spin text-gray-400" />
            </div>
          ) : olts.length === 0 ? (
            <p className="text-center text-gray-500 py-12">Nenhuma OLT cadastrada</p>
          ) : (
              <table className="provix-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Nome</th>
                    <th>Modelo</th>
                    <th>IP</th>
                    <th>Templates</th>
                    <th>Status</th>
                    <th className="text-right">Acoes</th>
                  </tr>
                </thead>
                <tbody>
                  {olts.map((olt) => (
                    <tr key={olt.id}>
                      <td className="font-mono text-xs text-gray-500">{olt.id}</td>
                      <td className="font-medium">{olt.name}</td>
                      <td>{olt.model || '—'}</td>
                      <td className="font-mono text-xs">
                        {olt.ip_address}:{olt.ssh_port}
                        {olt.vendor === 'huawei' && olt.access_protocol === 'telnet' ? ' Telnet' : ''}
                      </td>
                      <td>{olt.template_count ?? 0}</td>
                      <td>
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
                      <td className="text-right space-x-2 whitespace-nowrap">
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
                          onClick={() => handleDelete(olt)}
                          disabled={deletingId === olt.id}
                          className="inline-flex items-center gap-1 text-red-600 hover:underline text-xs disabled:opacity-50"
                        >
                          <Trash2 size={12} />
                          {deletingId === olt.id ? 'Excluindo...' : 'Excluir'}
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
                <label className="block text-gray-500 mb-1">Fabricante</label>
                <select
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.vendor}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      vendor: e.target.value as 'huawei' | 'parks' | 'zte' | '2flex' | 'cdata' | 'hioso',
                    })
                  }
                >
                  <option value="huawei">Huawei</option>
                  <option value="parks">Parks</option>
                  <option value="zte">ZTE</option>
                  <option value="2flex">2Flex</option>
                  <option value="cdata">C-Data</option>
                  <option value="hioso">HiOSO</option>
                </select>
              </div>
              <div>
                <label className="block text-gray-500 mb-1">
                  Porta {form.vendor === 'huawei' ? (form.access_protocol === 'telnet' ? 'Telnet' : 'SSH') : 'SSH/Telnet'}
                </label>
                <input
                  type="number"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.ssh_port}
                  onChange={(e) => setForm({ ...form, ssh_port: +e.target.value })}
                />
              </div>
              {form.vendor === 'huawei' && (
                <div>
                  <label className="block text-gray-500 mb-1">Protocolo</label>
                  <select
                    className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                    value={form.access_protocol}
                    onChange={(e) => {
                      const access_protocol = e.target.value === 'telnet' ? 'telnet' : 'ssh';
                      setForm((prev) => ({
                        ...prev,
                        access_protocol,
                        ssh_port:
                          access_protocol === 'telnet' && prev.ssh_port === 22
                            ? 23
                            : access_protocol === 'ssh' && prev.ssh_port === 23
                              ? 22
                              : prev.ssh_port,
                      }));
                    }}
                  >
                    <option value="ssh">SSH (Stelnet)</option>
                    <option value="telnet">Telnet</option>
                  </select>
                </div>
              )}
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
                <div style={{ fontSize: '11px', fontWeight: 500, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: '12px' }}>
                  Monitoramento SNMP
                </div>
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Comunidade</label>
                <input
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.snmp_community}
                  onChange={(e) => setForm({ ...form, snmp_community: e.target.value })}
                  autoComplete="off"
                />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Porta SNMP</label>
                <input
                  type="number"
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.snmp_port}
                  onChange={(e) => setForm({ ...form, snmp_port: +e.target.value })}
                />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Versao</label>
                <select
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={form.snmp_version}
                  onChange={(e) => setForm({ ...form, snmp_version: e.target.value === '1' ? '1' : '2c' })}
                >
                  <option value="2c">v2c</option>
                  <option value="1">v1</option>
                </select>
              </div>
              {form.vendor === 'cdata' && (
                <div>
                  <label className="block text-gray-500 mb-1">Padrao PON</label>
                  <select
                    className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                    value={form.pon_standard}
                    onChange={(e) => setForm({ ...form, pon_standard: e.target.value === 'epon' ? 'epon' : 'gpon' })}
                  >
                    <option value="gpon">GPON</option>
                    <option value="epon">EPON</option>
                  </select>
                </div>
              )}
              <label className="col-span-2 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                <input
                  type="checkbox"
                  checked={form.monitor_enabled}
                  onChange={(e) => setForm({ ...form, monitor_enabled: e.target.checked })}
                />
                Ler esta OLT no monitoramento
              </label>
              <p className="col-span-2 text-xs text-gray-500">
                Inventario de ONU, sinal RX e alarmes de LOS valem para ZTE, C-Data e HiOSO.
                Huawei, Parks e 2Flex entram no alarme de OLT inalcancavel. O sinal dessas ONUs continua na consulta do contrato.
              </p>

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
                  {/* 'Valores Padrao' cobre huawei E zte; apenas parks usa perfis de porta GPON */}
                  {form.vendor === 'parks'
                    ? 'Perfis de Porta GPON (Parks)'
                    : form.vendor === 'cdata' || form.vendor === 'hioso'
                      ? 'Somente monitoramento'
                      : 'Valores Padrao de Provisionamento'}
                </div>
              </div>

              {/* Ramo 'Valores Padrao' cobre huawei E zte (ambos usam VLAN/Line/Srv Profile). Apenas parks usa perfis de porta GPON abaixo. */}
              {form.vendor === 'cdata' || form.vendor === 'hioso' ? (
                <p className="col-span-2 text-sm text-gray-500">
                  O provisionamento por CLI destas OLTs nao faz parte deste modulo.
                </p>
              ) : form.vendor !== 'parks' ? (
                <>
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
              {form.vendor === 'huawei' && (
                <>
                  <div>
                    <label className="block text-gray-500 mb-1">Gemport</label>
                    <input
                      type="number"
                      className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                      value={form.default_gemport}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          default_gemport: e.target.value === '' ? '' : +e.target.value,
                        })
                      }
                    />
                    <span style={{ fontSize: '11px', color: '#9ca3af' }}>
                      Vazio = usa o do template ou 1.
                    </span>
                  </div>
                  <div>
                    <label className="block text-gray-500 mb-1">Profile TR-069 (profile-id)</label>
                    <input
                      type="number"
                      className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                      value={form.tr069_profile_id}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          tr069_profile_id: e.target.value === '' ? '' : +e.target.value,
                        })
                      }
                    />
                    <span style={{ fontSize: '11px', color: '#9ca3af' }}>
                      Vazio = a WAN sai como INTERNET, sem gerência TR-069.
                    </span>
                  </div>
                  <div>
                    <label className="block text-gray-500 mb-1">Perfil WAN (profile-id)</label>
                    <input
                      type="number"
                      className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                      value={form.wan_profile_id}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          wan_profile_id: e.target.value === '' ? '' : +e.target.value,
                        })
                      }
                    />
                    <span style={{ fontSize: '11px', color: '#9ca3af' }}>
                      Vazio = cria a interface WAN sem aplicar o perfil de NAT.
                    </span>
                  </div>
                </>
              )}
                </>
              ) : !editId ? (
                <div className="col-span-2 text-sm text-gray-500 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
                  Salve a OLT primeiro para configurar os perfis de porta GPON.
                </div>
              ) : (
                <div className="col-span-2 space-y-3">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => openProfileForm()}
                      className="px-3 py-1.5 text-xs bg-[#DC2626] text-white rounded-lg hover:bg-red-700"
                    >
                      Adicionar perfil
                    </button>
                  </div>
                  {parksProfilesLoading ? (
                    <div className="flex justify-center py-4">
                      <Loader2 className="animate-spin text-gray-400" size={20} />
                    </div>
                  ) : parksProfiles.length === 0 ? (
                    <p className="text-sm text-gray-500 text-center py-4">
                      Nenhum perfil cadastrado para esta OLT.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-lg">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b text-left text-gray-500">
                            <th className="p-2">Porta GPON</th>
                            <th className="p-2">Modo</th>
                            <th className="p-2">VLAN</th>
                            <th className="p-2">Flow Profile</th>
                            <th className="p-2">VLAN Translation</th>
                            <th className="p-2 text-right">Acoes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {parksProfiles.map((profile) => (
                            <tr key={profile.id} className="border-b border-gray-100 dark:border-gray-800 last:border-0">
                              <td className="p-2 font-mono">gpon1/{profile.gpon_port}</td>
                              <td className="p-2 capitalize">{profile.mode}</td>
                              <td className="p-2">{profile.vlan}</td>
                              <td className="p-2">{profile.flow_profile}</td>
                              <td className="p-2">{profile.vlan_translation_profile || '—'}</td>
                              <td className="p-2 text-right space-x-2">
                                <button
                                  type="button"
                                  onClick={() => openProfileForm(profile)}
                                  className="text-[#DC2626] hover:underline"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteProfile(profile.id)}
                                  className="text-red-500 hover:underline"
                                >
                                  Remover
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
            </form>
            {testResult && (
              <pre className="mt-3 p-2 bg-gray-50 dark:bg-[#0a0a0a] rounded text-xs font-mono max-h-24 overflow-auto whitespace-pre-wrap">
                {testResult}
              </pre>
            )}
            <div className="flex justify-between items-center gap-2 mt-6">
              {editId ? (
                <button
                  type="button"
                  onClick={() => {
                    const olt = olts.find((row) => row.id === editId);
                    if (olt) handleDelete(olt);
                  }}
                  disabled={deletingId === editId}
                  className="flex items-center gap-1 px-4 py-2 text-sm border border-red-200 text-red-600 rounded-lg disabled:opacity-50"
                >
                  <Trash2 size={14} />
                  {deletingId === editId ? 'Excluindo...' : 'Excluir'}
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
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
        </div>
      )}

      {profileFormOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-md p-6 border border-gray-200 dark:border-gray-800">
            <h2 className="text-lg font-semibold mb-4">
              {profileEditId ? 'Editar perfil de porta' : 'Adicionar perfil de porta'}
            </h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-gray-500 mb-1">Porta GPON</label>
                <input
                  type="number"
                  min={1}
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={profileForm.gpon_port}
                  onChange={(e) => setProfileForm({ ...profileForm, gpon_port: +e.target.value })}
                />
                <span className="text-xs text-gray-400">Ex: 1 para gpon1/1</span>
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Modo</label>
                <select
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={profileForm.mode}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      mode: e.target.value as 'bridge' | 'router',
                    })
                  }
                >
                  <option value="bridge">Bridge</option>
                  <option value="router">Router</option>
                </select>
              </div>
              <div>
                <label className="block text-gray-500 mb-1">VLAN</label>
                <input
                  type="number"
                  min={1}
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={profileForm.vlan}
                  onChange={(e) => setProfileForm({ ...profileForm, vlan: +e.target.value })}
                />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Perfil de flow</label>
                <input
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={profileForm.flow_profile}
                  onChange={(e) => setProfileForm({ ...profileForm, flow_profile: e.target.value })}
                />
              </div>
              {profileForm.mode === 'bridge' && (
                <div className="col-span-2">
                  <label className="block text-gray-500 mb-1">Perfil vlan-translation</label>
                  <input
                    className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                    value={profileForm.vlan_translation_profile}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, vlan_translation_profile: e.target.value })
                    }
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => setProfileFormOpen(false)}
                className="px-4 py-2 text-sm border rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={profileSaving}
                className="px-4 py-2 text-sm bg-[#DC2626] text-white rounded-lg disabled:opacity-50"
              >
                {profileSaving ? 'Salvando...' : 'Salvar perfil'}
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
