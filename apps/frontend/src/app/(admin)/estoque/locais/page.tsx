'use client';

import { useEffect, useState } from 'react';
import { Loader2, MapPin, Plus } from 'lucide-react';
import {
  createStockLocation,
  getStockLocations,
  inactivateStockLocation,
  updateStockLocation,
  LOCATION_TYPE_LABELS,
  isActiveFlag,
  type StockLocation,
  type StockLocationType,
} from '@/lib/stock-api';
import { extractError } from '@/lib/company-finance-utils';
import { useStockPermission } from '@/hooks/useStockPermission';
import {
  StockFieldLabel,
  StockModal,
  StockStatusBadge,
  stockBtnPrimary,
  stockBtnSecondary,
  stockInputClass,
  stockSelectClass,
} from '@/components/stock/StockUi';

type FormState = {
  name: string;
  type: StockLocationType;
  city: string;
};

const emptyForm: FormState = {
  name: '',
  type: 'outro',
  city: '',
};

export default function StockLocaisPage() {
  const { canCreate, canEdit, canDelete } = useStockPermission();
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<StockLocation | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await getStockLocations();
      setLocations(data || []);
    } catch {
      setLocations([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditItem(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (item: StockLocation) => {
    setEditItem(item);
    setForm({
      name: item.name,
      type: item.type,
      city: item.city || '',
    });
    setModalOpen(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        type: form.type,
        city: form.city.trim() || undefined,
      };

      if (editItem) {
        await updateStockLocation(editItem.id, payload);
      } else {
        await createStockLocation(payload);
      }

      setModalOpen(false);
      load();
    } catch (err) {
      alert(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: StockLocation) => {
    const active = isActiveFlag(item.is_active);
    const action = active ? 'inativar' : 'reativar';

    if (!window.confirm(`Deseja ${action} o local "${item.name}"?`)) return;

    try {
      if (active) {
        await inactivateStockLocation(item.id);
      } else {
        await updateStockLocation(item.id, { is_active: true });
      }
      load();
    } catch (err) {
      alert(extractError(err));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Locais de Estoque</h1>
        {canCreate && (
        <button type="button" onClick={openCreate} className={stockBtnPrimary}>
          <Plus size={16} />
          Novo Local
        </button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#0a0a0a]">
              <th className="p-3 text-left font-medium text-gray-500">Nome</th>
              <th className="p-3 text-left font-medium text-gray-500">Tipo</th>
              <th className="p-3 text-left font-medium text-gray-500">Cidade</th>
              <th className="p-3 text-left font-medium text-gray-500">Status</th>
              <th className="p-3 text-left font-medium text-gray-500">Acoes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="p-8 text-center">
                  <Loader2 className="mx-auto animate-spin" size={24} />
                </td>
              </tr>
            ) : locations.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-gray-500">
                  <MapPin size={40} className="mx-auto mb-2 opacity-50" />
                  Nenhum local cadastrado
                </td>
              </tr>
            ) : (
              locations.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-gray-100 last:border-0 dark:border-gray-800"
                >
                  <td className="p-3 font-medium">{item.name}</td>
                  <td className="p-3 text-gray-600 dark:text-gray-400">
                    {LOCATION_TYPE_LABELS[item.type] || item.type}
                  </td>
                  <td className="p-3 text-gray-500">{item.city || '-'}</td>
                  <td className="p-3">
                    <StockStatusBadge active={isActiveFlag(item.is_active)} />
                  </td>
                  <td className="p-3">
                    <div className="flex gap-3">
                      {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="text-xs text-[#DC2626] hover:underline"
                      >
                        Editar
                      </button>
                      )}
                      {isActiveFlag(item.is_active) ? (
                        canDelete && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(item)}
                            className="text-xs text-gray-400 hover:underline"
                          >
                            Inativar
                          </button>
                        )
                      ) : (
                        canEdit && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(item)}
                            className="text-xs text-gray-400 hover:underline"
                          >
                            Reativar
                          </button>
                        )
                      )}
                      {!canEdit && !canDelete && (
                        <span className="text-xs text-gray-500">-</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <StockModal
        open={modalOpen}
        title={editItem ? 'Editar Local' : 'Novo Local'}
        onClose={() => setModalOpen(false)}
      >
        <div className="space-y-3">
          <div>
            <StockFieldLabel>Nome *</StockFieldLabel>
            <input
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={stockInputClass}
            />
          </div>
          <div>
            <StockFieldLabel>Tipo</StockFieldLabel>
            <select
              value={form.type}
              onChange={(e) =>
                setForm({ ...form, type: e.target.value as StockLocationType })
              }
              className={stockSelectClass}
            >
              {Object.entries(LOCATION_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <StockFieldLabel>Cidade</StockFieldLabel>
            <input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className={stockInputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={stockBtnSecondary}>
              Cancelar
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || form.name.trim().length < 2}
              className={stockBtnPrimary}
            >
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      </StockModal>
    </div>
  );
}
