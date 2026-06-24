'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import {
  createStockProduct,
  getStockLocations,
  getStockProduct,
  updateStockProduct,
  type StockLocation,
  type StockProductPayload,
} from '@/lib/stock-api';
import { extractError } from '@/lib/company-finance-utils';
import {
  StockFieldLabel,
  stockBtnPrimary,
  stockBtnSecondary,
  stockHelpText,
  stockInputClass,
  stockSelectClass,
} from './StockUi';

type Props = {
  mode: 'create' | 'edit';
  productId?: number;
};

const emptyForm: StockProductPayload = {
  internal_code: '',
  name: '',
  barcode: '',
  category: '',
  manufacturer: '',
  model: '',
  unit_cost: undefined,
  unit_price: undefined,
  unit_of_measure: 'unidade',
  tracks_serial: false,
  min_stock_alert: undefined,
  default_location_id: undefined,
};

export default function StockProductForm({ mode, productId }: Props) {
  const router = useRouter();
  const [form, setForm] = useState<StockProductPayload>(emptyForm);
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getStockLocations()
      .then((r) => setLocations(r.data || []))
      .catch(() => setLocations([]));
  }, []);

  useEffect(() => {
    if (mode !== 'edit' || !productId) return;

    setLoading(true);
    getStockProduct(productId)
      .then((r) => {
        const p = r.data;
        setForm({
          internal_code: p.internal_code || '',
          name: p.name,
          barcode: p.barcode || '',
          category: p.category || '',
          manufacturer: p.manufacturer || '',
          model: p.model || '',
          unit_cost: p.unit_cost ? Number(p.unit_cost) : undefined,
          unit_price: p.unit_price ? Number(p.unit_price) : undefined,
          unit_of_measure: p.unit_of_measure || 'unidade',
          tracks_serial: p.tracks_serial === true || p.tracks_serial === 1,
          min_stock_alert: p.min_stock_alert ?? undefined,
          default_location_id: p.default_location_id ?? undefined,
        });
      })
      .catch(() => alert('Produto nao encontrado'))
      .finally(() => setLoading(false));
  }, [mode, productId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    const payload: StockProductPayload = {
      name: form.name.trim(),
      internal_code: form.internal_code?.trim() || undefined,
      barcode: form.barcode?.trim() || undefined,
      category: form.category?.trim() || undefined,
      manufacturer: form.manufacturer?.trim() || undefined,
      model: form.model?.trim() || undefined,
      unit_cost:
        form.unit_cost !== undefined && !Number.isNaN(Number(form.unit_cost))
          ? Number(form.unit_cost)
          : undefined,
      unit_price:
        form.unit_price !== undefined && !Number.isNaN(Number(form.unit_price))
          ? Number(form.unit_price)
          : undefined,
      unit_of_measure: form.unit_of_measure?.trim() || 'unidade',
      tracks_serial: !!form.tracks_serial,
      min_stock_alert:
        form.min_stock_alert !== undefined && !Number.isNaN(Number(form.min_stock_alert))
          ? Number(form.min_stock_alert)
          : undefined,
      default_location_id: form.default_location_id ? Number(form.default_location_id) : null,
    };

    try {
      if (mode === 'create') {
        await createStockProduct(payload);
      } else if (productId) {
        await updateStockProduct(productId, payload);
      }
      router.push('/estoque/produtos');
    } catch (err) {
      alert(extractError(err));
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="animate-spin text-gray-400" size={28} />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
          <StockFieldLabel>Codigo interno</StockFieldLabel>
          <input
            value={form.internal_code || ''}
            onChange={(e) => setForm({ ...form, internal_code: e.target.value })}
            className={stockInputClass}
          />
        </div>
        <div>
          <StockFieldLabel>Categoria</StockFieldLabel>
          <input
            value={form.category || ''}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className={stockInputClass}
            placeholder="Ex: ONU, cabo, conector"
          />
        </div>
        <div>
          <StockFieldLabel>Fabricante</StockFieldLabel>
          <input
            value={form.manufacturer || ''}
            onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
            className={stockInputClass}
          />
        </div>
        <div>
          <StockFieldLabel>Modelo</StockFieldLabel>
          <input
            value={form.model || ''}
            onChange={(e) => setForm({ ...form, model: e.target.value })}
            className={stockInputClass}
            placeholder="Ex: HG8245H"
          />
        </div>
        <div>
          <StockFieldLabel>Codigo de barras</StockFieldLabel>
          <input
            value={form.barcode || ''}
            onChange={(e) => setForm({ ...form, barcode: e.target.value })}
            className={stockInputClass}
          />
        </div>
        <div>
          <StockFieldLabel>Unidade de medida</StockFieldLabel>
          <input
            value={form.unit_of_measure || 'unidade'}
            onChange={(e) => setForm({ ...form, unit_of_measure: e.target.value })}
            className={stockInputClass}
            placeholder="unidade, metro, caixa"
          />
        </div>
        <div>
          <StockFieldLabel>Custo unitario (R$)</StockFieldLabel>
          <input
            type="number"
            min={0}
            step="0.01"
            value={form.unit_cost ?? ''}
            onChange={(e) =>
              setForm({
                ...form,
                unit_cost: e.target.value === '' ? undefined : Number(e.target.value),
              })
            }
            className={stockInputClass}
          />
        </div>
        <div>
          <StockFieldLabel>Preco unitario (R$)</StockFieldLabel>
          <input
            type="number"
            min={0}
            step="0.01"
            value={form.unit_price ?? ''}
            onChange={(e) =>
              setForm({
                ...form,
                unit_price: e.target.value === '' ? undefined : Number(e.target.value),
              })
            }
            className={stockInputClass}
          />
        </div>
        <div>
          <StockFieldLabel>Estoque minimo (alerta)</StockFieldLabel>
          <input
            type="number"
            min={0}
            value={form.min_stock_alert ?? ''}
            onChange={(e) =>
              setForm({
                ...form,
                min_stock_alert: e.target.value === '' ? undefined : Number(e.target.value),
              })
            }
            className={stockInputClass}
          />
        </div>
        <div>
          <StockFieldLabel>Local padrao</StockFieldLabel>
          <select
            value={form.default_location_id ?? ''}
            onChange={(e) =>
              setForm({
                ...form,
                default_location_id: e.target.value ? Number(e.target.value) : undefined,
              })
            }
            className={stockSelectClass}
          >
            <option value="">Nenhum</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-800">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={!!form.tracks_serial}
            onChange={(e) => setForm({ ...form, tracks_serial: e.target.checked })}
            className="mt-1 h-4 w-4 rounded border-gray-300 text-[#DC2626] focus:ring-[#DC2626]"
          />
          <div>
            <span className="text-sm font-medium">Rastreamento por serie individual</span>
            <p className={stockHelpText}>
              Ative para produtos que precisam de numero de serie individual, como ONUs e
              roteadores. Deixe desativado para itens como cabo, conectores, etc.
            </p>
          </div>
        </label>
      </div>

      <div className="flex gap-3 pt-2">
        <button type="button" onClick={() => router.push('/estoque/produtos')} className={stockBtnSecondary}>
          Cancelar
        </button>
        <button type="submit" disabled={saving} className={stockBtnPrimary}>
          {saving && <Loader2 size={14} className="animate-spin" />}
          {mode === 'create' ? 'Cadastrar' : 'Salvar'}
        </button>
      </div>
    </form>
  );
}
