'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileCode, Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import {
  createTemplate,
  deleteTemplate,
  getOlts,
  getTemplates,
  getTemplate,
  updateTemplate,
} from '@/lib/olt-api';

const TEMPLATE_VARS = [
  '{serial_number}',
  '{serial}',
  '{sn}',
  '{slot}',
  '{port}',
  '{pon}',
  '{ont_id}',
  '{onu}',
  '{lineprofile}',
  '{srvprofile}',
  '{vlan}',
  '{cliente_nome}',
  '{pppoe_login}',
  '{desc}',
  '{descricao}',
  '{description}',
  '{fsp}',
];

const DEFAULT_PROVISION = `interface gpon 0/{slot}
ont add {port} sn-auth {serial_number} omci ont-lineprofile-id {lineprofile} ont-srvprofile-id {srvprofile} desc "{pppoe_login}"
quit
interface gpon 0/{slot}
ont port native-vlan {port} {ont_id} eth 1 vlan {vlan}
quit
service-port vlan {vlan} gpon 0/{slot}/{port} ont {ont_id} gemport 1 multi-service user-vlan {vlan} tag-transform translate`;

const DEFAULT_REMOVE = `display service-port port 0/{slot}/{port} ont {ont_id}
undo service-port {index}
interface gpon 0/{slot}
ont delete {port} {ont_id}
quit`;

type TemplateRow = {
  id: number;
  name: string;
  olt_id: number;
  olt_name: string;
  has_remove_script?: number;
  active: number;
};

export default function OltTemplatesPage() {
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [olts, setOlts] = useState<{ id: number; name: string }[]>([]);
  const [filterOlt, setFilterOlt] = useState('');
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const provisionRef = useRef<HTMLTextAreaElement>(null);

  const [form, setForm] = useState({
    name: '',
    olt_id: 0,
    script_provision: DEFAULT_PROVISION,
    script_remove: DEFAULT_REMOVE,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const oltId = filterOlt ? parseInt(filterOlt, 10) : undefined;
      const [tplRes, oltRes] = await Promise.all([
        getTemplates(oltId),
        getOlts(),
      ]);
      setTemplates(Array.isArray(tplRes.data) ? tplRes.data : []);
      setOlts(Array.isArray(oltRes.data) ? oltRes.data.filter((o: any) => o.active) : []);
    } catch {
      setTemplates([]);
    } finally {
      setLoading(false);
    }
  }, [filterOlt]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditId(null);
    setForm({
      name: '',
      olt_id: olts[0]?.id || 0,
      script_provision: DEFAULT_PROVISION,
      script_remove: DEFAULT_REMOVE,
    });
    setFormOpen(true);
  };

  const openEdit = async (id: number) => {
    try {
      const { data } = await getTemplate(id);
      setEditId(id);
      setForm({
        name: data.name || '',
        olt_id: data.olt_id,
        script_provision: data.script_provision || DEFAULT_PROVISION,
        script_remove: data.script_remove || DEFAULT_REMOVE,
      });
      setFormOpen(true);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao carregar template');
    }
  };

  const insertVar = (v: string) => {
    const el = provisionRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const text = form.script_provision;
    const next = text.slice(0, start) + v + text.slice(end);
    setForm({ ...form, script_provision: next });
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + v.length, start + v.length);
    }, 0);
  };

  const handleSave = async () => {
    if (!form.name || !form.olt_id || !form.script_provision) {
      alert('Preencha nome, OLT e script de provisionamento');
      return;
    }
    setSaving(true);
    try {
      if (editId) await updateTemplate(editId, form);
      else await createTemplate(form);
      setFormOpen(false);
      await load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao salvar template');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!confirm(`Excluir template "${name}"?`)) return;
    try {
      await deleteTemplate(id);
      await load();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao excluir');
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FileCode size={24} className="text-[#DC2626]" />
            Templates de OLT
          </h1>
          <p className="text-gray-500 text-sm mt-1">
            <Link href="/configuracoes/olts" className="text-[#F97316] hover:underline">
              OLTs Cadastradas
            </Link>
            {' / Templates'}
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] text-white rounded-lg text-sm hover:bg-red-700"
        >
          <Plus size={16} />
          Novo Template
        </button>
      </div>

      <div className="mb-4">
        <label className="text-sm text-gray-500 mr-2">Filtrar por OLT:</label>
        <select
          className="border rounded-lg px-3 py-1.5 text-sm dark:bg-[#0a0a0a] dark:border-gray-700"
          value={filterOlt}
          onChange={(e) => setFilterOlt(e.target.value)}
        >
          <option value="">Todas</option>
          {olts.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="animate-spin text-gray-400" />
          </div>
        ) : templates.length === 0 ? (
          <p className="text-center text-gray-500 py-12">Nenhum template cadastrado</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-left text-gray-500">
                  <th className="p-3">Nome</th>
                  <th className="p-3">OLT</th>
                  <th className="p-3">Scripts</th>
                  <th className="p-3 text-right">Acoes</th>
                </tr>
              </thead>
              <tbody>
                {templates.map((t) => (
                  <tr key={t.id} className="border-b border-gray-100 dark:border-gray-800 last:border-0">
                    <td className="p-3 font-medium">{t.name}</td>
                    <td className="p-3">{t.olt_name}</td>
                    <td className="p-3 text-xs text-gray-500">
                      Prov{t.has_remove_script ? ' + Rem' : ''}
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button type="button" onClick={() => openEdit(t.id)} className="text-[#DC2626] hover:underline text-xs">
                        Editar
                      </button>
                      <button type="button" onClick={() => handleDelete(t.id, t.name)} className="text-red-500 hover:underline text-xs">
                        Excluir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-2xl p-6 border border-gray-200 dark:border-gray-800 max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-semibold mb-4">{editId ? 'Editar Template' : 'Novo Template'}</h2>
            <div className="grid grid-cols-2 gap-3 text-sm mb-4">
              <div>
                <label className="block text-gray-500 mb-1">Nome *</label>
                <input className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">OLT *</label>
                <select className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700" value={form.olt_id || ''} onChange={(e) => setForm({ ...form, olt_id: +e.target.value })}>
                  <option value="">Selecionar</option>
                  {olts.map((o) => (
                    <option key={o.id} value={o.id}>{o.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-xs text-gray-500 mb-2">Variaveis disponiveis (clique para inserir no script de provisionamento):</p>
            <div className="flex flex-wrap gap-1 mb-4">
              {TEMPLATE_VARS.map((v) => (
                <button key={v} type="button" onClick={() => insertVar(v)} className="px-2 py-0.5 text-xs font-mono bg-gray-100 dark:bg-gray-800 rounded hover:bg-orange-100 dark:hover:bg-orange-900/30">
                  {v}
                </button>
              ))}
            </div>
            <div className="space-y-4 text-sm">
              <div>
                <label className="block text-gray-500 mb-1">Script de Provisionamento *</label>
                <textarea ref={provisionRef} rows={10} className="w-full border rounded-lg px-3 py-2 font-mono text-xs dark:bg-[#0a0a0a] dark:border-gray-700" value={form.script_provision} onChange={(e) => setForm({ ...form, script_provision: e.target.value })} />
              </div>
              <div>
                <label className="block text-gray-500 mb-1">Script de Remocao</label>
                <textarea rows={7} className="w-full border rounded-lg px-3 py-2 font-mono text-xs dark:bg-[#0a0a0a] dark:border-gray-700" value={form.script_remove} onChange={(e) => setForm({ ...form, script_remove: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm border rounded-lg">Cancelar</button>
              <button type="button" onClick={handleSave} disabled={saving} className="px-4 py-2 text-sm bg-[#DC2626] text-white rounded-lg disabled:opacity-50">
                {saving ? 'Salvando...' : 'Salvar Template'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
