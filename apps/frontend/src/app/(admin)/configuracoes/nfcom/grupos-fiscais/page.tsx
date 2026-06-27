'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Pencil, Trash2, X } from 'lucide-react';
import {
  createNfcomGrupoFiscal,
  deleteNfcomGrupoFiscal,
  getNfcomGruposFiscais,
  updateNfcomGrupoFiscal,
} from '@/lib/api';

type GrupoFiscal = {
  id: number;
  nome: string;
  descricao?: string | null;
  crt: number;
  tipo_servico: string;
  cst_icms: string;
  aliquota_icms: string | number;
  aliquota_pis: string | number;
  aliquota_cofins: string | number;
  aliquota_fust: string | number;
  aliquota_funttel: string | number;
  cfop: string;
  cclass?: string | null;
  cst_ibscbs: string;
  cclasstrib?: string | null;
  aliquota_ibsuf: string | number;
  aliquota_ibsmun: string | number;
  aliquota_cbs: string | number;
  ativo: number | boolean;
};

type FormState = {
  nome: string;
  descricao: string;
  crt: number;
  tipo_servico: string;
  cst_icms: string;
  aliquota_icms: string;
  aliquota_pis: string;
  aliquota_cofins: string;
  aliquota_fust: string;
  aliquota_funttel: string;
  cfop: string;
  cclass: string;
  cst_ibscbs: string;
  cclasstrib: string;
  aliquota_ibsuf: string;
  aliquota_ibsmun: string;
  aliquota_cbs: string;
  ativo: boolean;
};

const emptyForm = (): FormState => ({
  nome: '',
  descricao: '',
  crt: 1,
  tipo_servico: 'SCM',
  cst_icms: '90',
  aliquota_icms: '0',
  aliquota_pis: '0',
  aliquota_cofins: '0',
  aliquota_fust: '0',
  aliquota_funttel: '0',
  cfop: '5307',
  cclass: '0100401',
  cst_ibscbs: '400',
  cclasstrib: '',
  aliquota_ibsuf: '0',
  aliquota_ibsmun: '0',
  aliquota_cbs: '0',
  ativo: true,
});

const crtLabel = (crt: number) => (crt === 1 ? 'Simples Nacional' : 'Lucro Presumido/Real');

function applyCrtRules(crt: number, prev: FormState): FormState {
  if (crt === 1) {
    return {
      ...prev,
      crt,
      cst_icms: '90',
      cst_ibscbs: '400',
      aliquota_icms: '0',
      aliquota_pis: '0',
      aliquota_cofins: '0',
      aliquota_fust: '0',
      aliquota_funttel: '0',
      aliquota_ibsuf: '0',
      aliquota_ibsmun: '0',
      aliquota_cbs: '0',
    };
  }
  return {
    ...prev,
    crt,
    cst_ibscbs: '010',
    aliquota_cbs: '0.90',
  };
}

function grupoToForm(g: GrupoFiscal): FormState {
  return {
    nome: g.nome,
    descricao: g.descricao || '',
    crt: Number(g.crt),
    tipo_servico: g.tipo_servico,
    cst_icms: g.cst_icms,
    aliquota_icms: String(g.aliquota_icms),
    aliquota_pis: String(g.aliquota_pis),
    aliquota_cofins: String(g.aliquota_cofins),
    aliquota_fust: String(g.aliquota_fust),
    aliquota_funttel: String(g.aliquota_funttel),
    cfop: g.cfop,
    cclass: g.cclass || '',
    cst_ibscbs: g.cst_ibscbs,
    cclasstrib: g.cclasstrib || '',
    aliquota_ibsuf: String(g.aliquota_ibsuf),
    aliquota_ibsmun: String(g.aliquota_ibsmun),
    aliquota_cbs: String(g.aliquota_cbs),
    ativo: !!g.ativo,
  };
}

function formToPayload(form: FormState) {
  return {
    nome: form.nome,
    descricao: form.descricao || undefined,
    crt: form.crt,
    tipo_servico: form.tipo_servico,
    cst_icms: form.cst_icms,
    aliquota_icms: Number(form.aliquota_icms) || 0,
    aliquota_pis: Number(form.aliquota_pis) || 0,
    aliquota_cofins: Number(form.aliquota_cofins) || 0,
    aliquota_fust: Number(form.aliquota_fust) || 0,
    aliquota_funttel: Number(form.aliquota_funttel) || 0,
    cfop: form.cfop,
    cclass: form.cclass || undefined,
    cst_ibscbs: form.cst_ibscbs,
    cclasstrib: form.cclasstrib || undefined,
    aliquota_ibsuf: Number(form.aliquota_ibsuf) || 0,
    aliquota_ibsmun: Number(form.aliquota_ibsmun) || 0,
    aliquota_cbs: Number(form.aliquota_cbs) || 0,
    ativo: form.ativo,
  };
}

export default function GruposFiscaisPage() {
  const [loading, setLoading] = useState(true);
  const [grupos, setGrupos] = useState<GrupoFiscal[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [salvando, setSalvando] = useState(false);

  const inp =
    'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed';

  const load = useCallback(() => {
    setLoading(true);
    getNfcomGruposFiscais()
      .then((r) => setGrupos(Array.isArray(r.data) ? r.data : []))
      .catch(() => setGrupos([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (g: GrupoFiscal) => {
    setEditingId(g.id);
    setForm(grupoToForm(g));
    setModalOpen(true);
  };

  const handleCrtChange = (crt: number) => {
    setForm((prev) => applyCrtRules(crt, prev));
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nome.trim()) {
      alert('Informe o nome do grupo');
      return;
    }
    setSalvando(true);
    try {
      const payload = formToPayload(form);
      if (editingId) {
        await updateNfcomGrupoFiscal(editingId, payload);
        alert('Grupo fiscal atualizado com sucesso!');
      } else {
        await createNfcomGrupoFiscal(payload);
        alert('Grupo fiscal criado com sucesso!');
      }
      setModalOpen(false);
      load();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao salvar grupo fiscal');
    }
    setSalvando(false);
  };

  const handleExcluir = async (g: GrupoFiscal) => {
    if (!confirm(`Excluir o grupo "${g.nome}"?`)) return;
    try {
      await deleteNfcomGrupoFiscal(g.id);
      alert('Grupo fiscal excluido.');
      load();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao excluir');
    }
  };

  const fiscalDisabled = form.crt === 1;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 text-sm text-gray-500 mb-1">
            <Link href="/configuracoes/nfcom" className="hover:text-[#DC2626]">
              Fiscal NFCom
            </Link>
            <span>/</span>
            <span>Grupos Fiscais</span>
          </div>
          <h1 className="text-2xl font-bold">Grupos Fiscais NFCom</h1>
          <p className="text-sm text-gray-500 mt-1">
            Configure as regras de tributacao por tipo de servico e regime
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"
        >
          Novo Grupo
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-[#DC2626]" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-900/50 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Regime</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">CST ICMS</th>
                <th className="px-4 py-3">ICMS%</th>
                <th className="px-4 py-3">PIS%</th>
                <th className="px-4 py-3">COFINS%</th>
                <th className="px-4 py-3">CST IBS/CBS</th>
                <th className="px-4 py-3">CBS%</th>
                <th className="px-4 py-3">Ativo</th>
                <th className="px-4 py-3">Acoes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
              {grupos.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-gray-500">
                    Nenhum grupo fiscal cadastrado.
                  </td>
                </tr>
              ) : (
                grupos.map((g) => (
                  <tr key={g.id} className="bg-white dark:bg-[#111111]">
                    <td className="px-4 py-3 font-medium">{g.nome}</td>
                    <td className="px-4 py-3">{crtLabel(Number(g.crt))}</td>
                    <td className="px-4 py-3">{g.tipo_servico}</td>
                    <td className="px-4 py-3">{g.cst_icms}</td>
                    <td className="px-4 py-3">{g.aliquota_icms}</td>
                    <td className="px-4 py-3">{g.aliquota_pis}</td>
                    <td className="px-4 py-3">{g.aliquota_cofins}</td>
                    <td className="px-4 py-3">{g.cst_ibscbs}</td>
                    <td className="px-4 py-3">{g.aliquota_cbs}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs ${
                          g.ativo
                            ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                            : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                        }`}
                      >
                        {g.ativo ? 'Sim' : 'Nao'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(g)}
                          className="p-1.5 rounded border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
                          title="Editar"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExcluir(g)}
                          className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/30"
                          title="Excluir"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-gray-800">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-800">
              <h2 className="text-lg font-semibold">
                {editingId ? 'Editar Grupo Fiscal' : 'Novo Grupo Fiscal'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSalvar} className="p-6 space-y-6">
              <section>
                <h3 className="text-sm font-semibold text-[#DC2626] mb-3">Identificacao</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium mb-1">Nome *</label>
                    <input required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} className={inp} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium mb-1">Descricao</label>
                    <input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} className={inp} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Regime Tributario</label>
                    <select
                      value={form.crt}
                      onChange={(e) => handleCrtChange(Number(e.target.value))}
                      className={inp}
                    >
                      <option value={1}>Simples Nacional (1)</option>
                      <option value={3}>Lucro Presumido/Real (3)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Tipo de Servico</label>
                    <select value={form.tipo_servico} onChange={(e) => setForm({ ...form, tipo_servico: e.target.value })} className={inp}>
                      <option value="SCM">SCM</option>
                      <option value="SVA">SVA</option>
                      <option value="STFC">STFC</option>
                      <option value="SeAC">SeAC</option>
                      <option value="Outros">Outros</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} />
                      Ativo
                    </label>
                  </div>
                </div>
              </section>

              <section>
                <h3 className="text-sm font-semibold text-[#DC2626] mb-3">ICMS</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">CST ICMS</label>
                    <select
                      value={form.cst_icms}
                      disabled={fiscalDisabled}
                      onChange={(e) => setForm({ ...form, cst_icms: e.target.value })}
                      className={inp}
                    >
                      <option value="90">90 — Simples Nacional</option>
                      <option value="00">00 — Tributado integralmente</option>
                      <option value="40">40 — Isento</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Aliquota ICMS (%)</label>
                    <input type="number" step="0.01" min="0" disabled={fiscalDisabled} value={form.aliquota_icms} onChange={(e) => setForm({ ...form, aliquota_icms: e.target.value })} className={inp} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">CFOP</label>
                    <input value={form.cfop} maxLength={4} onChange={(e) => setForm({ ...form, cfop: e.target.value.replace(/\D/g, '').slice(0, 4) })} className={inp} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Classificacao NFCom (cClass)</label>
                    <input value={form.cclass} onChange={(e) => setForm({ ...form, cclass: e.target.value })} placeholder="0100401" className={inp} />
                  </div>
                </div>
              </section>

              <section>
                <h3 className="text-sm font-semibold text-[#DC2626] mb-3">PIS / COFINS / FUST / FUNTTEL</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">Aliquota PIS (%)</label>
                    <input type="number" step="0.01" min="0" disabled={fiscalDisabled} value={form.aliquota_pis} onChange={(e) => setForm({ ...form, aliquota_pis: e.target.value })} className={inp} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Aliquota COFINS (%)</label>
                    <input type="number" step="0.01" min="0" disabled={fiscalDisabled} value={form.aliquota_cofins} onChange={(e) => setForm({ ...form, aliquota_cofins: e.target.value })} className={inp} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Aliquota FUST (%)</label>
                    <input type="number" step="0.01" min="0" disabled={fiscalDisabled} value={form.aliquota_fust} onChange={(e) => setForm({ ...form, aliquota_fust: e.target.value })} className={inp} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Aliquota FUNTTEL (%)</label>
                    <input type="number" step="0.01" min="0" disabled={fiscalDisabled} value={form.aliquota_funttel} onChange={(e) => setForm({ ...form, aliquota_funttel: e.target.value })} className={inp} />
                  </div>
                </div>
              </section>

              <section>
                <h3 className="text-sm font-semibold text-[#DC2626] mb-3">IBS/CBS — Reforma Tributaria</h3>
                <p className="text-xs text-gray-500 mb-3">
                  Obrigatorio para Regime Normal a partir de 03/08/2026. Para Simples Nacional os valores ficam zerados automaticamente.
                </p>
                <p className="text-xs mb-3">
                  <a
                    href="https://dfe-portal.svrs.rs.gov.br/CFF/ClassificacaoTributaria"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#DC2626] hover:underline"
                  >
                    Consulte a tabela oficial: dfe-portal.svrs.rs.gov.br/CFF/ClassificacaoTributaria
                  </a>
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">CST IBS/CBS</label>
                    <select
                      value={form.cst_ibscbs}
                      disabled={fiscalDisabled}
                      onChange={(e) => setForm({ ...form, cst_ibscbs: e.target.value })}
                      className={inp}
                    >
                      <option value="010">010 — Tributacao Normal</option>
                      <option value="400">400 — Isento/Simples</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">cClassTrib (SVRS)</label>
                    <input value={form.cclasstrib} disabled={fiscalDisabled} onChange={(e) => setForm({ ...form, cclasstrib: e.target.value })} className={inp} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Aliquota IBS Estadual (%)</label>
                    <input type="number" step="0.01" min="0" disabled={fiscalDisabled} value={form.aliquota_ibsuf} onChange={(e) => setForm({ ...form, aliquota_ibsuf: e.target.value })} className={inp} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Aliquota IBS Municipal (%)</label>
                    <input type="number" step="0.01" min="0" disabled={fiscalDisabled} value={form.aliquota_ibsmun} onChange={(e) => setForm({ ...form, aliquota_ibsmun: e.target.value })} className={inp} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Aliquota CBS (%)</label>
                    <input type="number" step="0.01" min="0" disabled={fiscalDisabled} value={form.aliquota_cbs} onChange={(e) => setForm({ ...form, aliquota_cbs: e.target.value })} className={inp} />
                  </div>
                </div>
              </section>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-200 dark:border-gray-800">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2"
                >
                  {salvando && <Loader2 size={14} className="animate-spin" />}
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
