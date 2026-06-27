'use client';

import { useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { createFinCategory, getFinCategories, toggleFinCategory, updateFinCategory } from '@/lib/api';
import { extractError } from '@/lib/company-finance-utils';
import {
  btnPrimary,
  btnSecondary,
  CompanyFinanceModal,
  FieldLabel,
  inputClass,
  selectClass,
  StatusBadge,
} from '@/components/company-finance/CompanyFinanceUi';

type Category = {
  id: number;
  name: string;
  type: string;
  is_default: number;
  active: number;
};

export default function CategoriasPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editCat, setEditCat] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'expense' });

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await getFinCategories(filter || undefined);
      setCategories(data || []);
    } catch {
      setCategories([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filter]);

  const openCreate = () => {
    setEditCat(null);
    setForm({ name: '', type: 'expense' });
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    if (cat.is_default) return;
    setEditCat(cat);
    setForm({ name: cat.name, type: cat.type });
    setModalOpen(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      if (editCat) {
        await updateFinCategory(editCat.id, { name: form.name });
      } else {
        await createFinCategory({ name: form.name, type: form.type });
      }
      setModalOpen(false);
      load();
    } catch (err) {
      alert(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (cat: Category) => {
    if (cat.is_default) return;
    try {
      await toggleFinCategory(cat.id);
      load();
    } catch (err) {
      alert(extractError(err));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Categorias Financeiras</h1>
        <button type="button" onClick={openCreate} className={`flex items-center gap-2 ${btnPrimary}`}>
          <Plus size={16} /> Nova Categoria
        </button>
      </div>

      <div className="mb-4">
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className={selectClass}>
          <option value="">Todas</option>
          <option value="expense">Despesas</option>
          <option value="revenue">Receitas</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
              <th className="p-3 text-left font-medium text-gray-500">Nome</th>
              <th className="p-3 text-left font-medium text-gray-500">Tipo</th>
              <th className="p-3 text-left font-medium text-gray-500">Origem</th>
              <th className="p-3 text-left font-medium text-gray-500">Status</th>
              <th className="p-3 text-left font-medium text-gray-500">Acoes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="p-8 text-center"><Loader2 className="mx-auto animate-spin" size={24} /></td></tr>
            ) : categories.length === 0 ? (
              <tr><td colSpan={5} className="p-8 text-center text-gray-500">Nenhuma categoria</td></tr>
            ) : (
              categories.map((cat) => (
                <tr key={cat.id} className="border-b border-gray-100 dark:border-gray-800">
                  <td className="p-3 font-medium">{cat.name}</td>
                  <td className="p-3">
                    <StatusBadge
                      label={cat.type === 'expense' ? 'Despesa' : 'Receita'}
                      className={cat.type === 'expense' ? 'bg-red-500/15 text-red-400' : 'bg-green-500/15 text-green-400'}
                    />
                  </td>
                  <td className="p-3 text-gray-500">{cat.is_default ? 'Sistema' : 'Personalizada'}</td>
                  <td className="p-3">
                    <StatusBadge
                      label={cat.active ? 'Ativa' : 'Inativa'}
                      className={cat.active ? 'bg-green-500/15 text-green-500' : 'bg-gray-500/15 text-gray-400'}
                    />
                  </td>
                  <td className="p-3">
                    {!cat.is_default && (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => openEdit(cat)} className="text-xs text-[#DC2626] hover:underline">Editar</button>
                        <button type="button" onClick={() => handleToggle(cat)} className="text-xs text-gray-400 hover:underline">
                          {cat.active ? 'Desativar' : 'Ativar'}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <CompanyFinanceModal open={modalOpen} title={editCat ? 'Editar Categoria' : 'Nova Categoria'} onClose={() => setModalOpen(false)}>
        <div className="space-y-3">
          <div><FieldLabel>Nome</FieldLabel><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} /></div>
          {!editCat && (
            <div>
              <FieldLabel>Tipo</FieldLabel>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={selectClass}>
                <option value="expense">Despesa</option>
                <option value="revenue">Receita</option>
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancelar</button>
            <button type="button" onClick={save} disabled={saving} className={btnPrimary}>{saving ? 'Salvando...' : 'Salvar'}</button>
          </div>
        </div>
      </CompanyFinanceModal>
    </div>
  );
}
