'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDownToLine, CheckCircle2, Loader2, Printer } from 'lucide-react';
import StockTombamentoQrLabel from '@/components/stock/StockTombamentoQrLabel';
import { printStockTombamentoLabels } from '@/lib/stock-qrcode.util';
import {
  getStockLocations,
  getStockProducts,
  isActiveFlag,
  registerStockEntrada,
  STOCK_MOVEMENT_TYPE_LABELS,
  type StockLocation,
  type StockProduct,
} from '@/lib/stock-api';
import { extractError } from '@/lib/company-finance-utils';
import { useStockPermission } from '@/hooks/useStockPermission';
import { StockAccessDenied } from '@/components/stock/StockAccessDenied';
import {
  StockFieldLabel,
  stockBtnPrimary,
  stockBtnSecondary,
  stockHelpText,
  stockInputClass,
  stockSelectClass,
} from '@/components/stock/StockUi';

type EntradaItemCreated = {
  id: number;
  tombamento_code: string;
  serial_number: string | null;
};

type EntradaSuccess = {
  type: 'serial' | 'quantity';
  quantity: number;
  productName: string;
  items: EntradaItemCreated[];
};

export default function StockEntradaPage() {
  const { canCreate, loading: permLoading } = useStockPermission();
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<EntradaSuccess | null>(null);

  const [productId, setProductId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [movementType, setMovementType] = useState<'entrada_compra' | 'entrada_correcao'>(
    'entrada_compra',
  );
  const [quantity, setQuantity] = useState('1');
  const [serialLines, setSerialLines] = useState('');
  const [notes, setNotes] = useState('');
  const [occurredAt, setOccurredAt] = useState('');

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === productId) ?? null,
    [products, productId],
  );

  const tracksSerial =
    selectedProduct?.tracks_serial === true || selectedProduct?.tracks_serial === 1;

  useEffect(() => {
    Promise.all([getStockLocations(), getStockProducts({ ativo: 'ativo' })])
      .then(([locRes, prodRes]) => {
        const locs = (locRes.data || []).filter((l) => isActiveFlag(l.is_active));
        const prods = (prodRes.data || []).filter((p) => isActiveFlag(p.is_active));
        setLocations(locs);
        setProducts(prods);
        if (prods.length === 1) setProductId(String(prods[0].id));
        if (locs.length === 1) setLocationId(String(locs[0].id));
        else if (prods.length === 1 && prods[0].default_location_id) {
          setLocationId(String(prods[0].default_location_id));
        }
      })
      .catch(() => {
        setLocations([]);
        setProducts([]);
      })
      .finally(() => setLoadingData(false));
  }, []);

  useEffect(() => {
    if (!selectedProduct?.default_location_id || locationId) return;
    setLocationId(String(selectedProduct.default_location_id));
  }, [selectedProduct, locationId]);

  const resetForm = () => {
    setSuccess(null);
    setError('');
    setQuantity('1');
    setSerialLines('');
    setNotes('');
    setOccurredAt('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess(null);

    if (!productId || !locationId) {
      setError('Selecione produto e local de destino.');
      return;
    }

    const qty = Math.max(1, parseInt(quantity, 10) || 1);
    if (qty > 500) {
      setError('Quantidade maxima por entrada: 500.');
      return;
    }

    const serialNumbers = serialLines
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    if (serialNumbers.length > 0 && serialNumbers.length !== qty) {
      setError(
        `Informe exatamente ${qty} numero(s) de serie (um por linha) ou deixe o campo vazio.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        product_id: +productId,
        movement_type: movementType,
        location_id: +locationId,
        quantity: qty,
        ...(serialNumbers.length > 0 ? { serial_numbers: serialNumbers } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(occurredAt ? { occurred_at: `${occurredAt}T12:00:00` } : {}),
      };

      const { data } = await registerStockEntrada(payload);

      const items: EntradaItemCreated[] =
        data.type === 'serial'
          ? (data.items || []).map((item) => ({
              id: item.id,
              tombamento_code: item.tombamento_code,
              serial_number: item.serial_number ?? null,
            }))
          : [];

      setSuccess({
        type: data.type,
        quantity: data.quantity,
        productName: selectedProduct?.name || '',
        items,
      });

      setQuantity('1');
      setSerialLines('');
      setNotes('');
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintAllLabels = async () => {
    if (!success?.items.length) return;
    try {
      await printStockTombamentoLabels(
        success.items.map((item) => ({
          itemId: item.id,
          tombamentoCode: item.tombamento_code,
          productName: success.productName,
          serialNumber: item.serial_number,
        })),
      );
    } catch {
      alert('Erro ao imprimir as etiquetas.');
    }
  };

  if (loadingData || permLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  if (!canCreate) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold">Entrada de Estoque</h1>
        <StockAccessDenied />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center gap-2 text-sm text-gray-500">
        <Link href="/estoque/produtos" className="text-[#DC2626] hover:underline">
          Estoque
        </Link>
        <span>/</span>
        <span className="text-gray-700 dark:text-gray-300">Entrada</span>
      </div>

      <div className="mb-6 flex items-start gap-3">
        <ArrowDownToLine className="mt-1 flex-shrink-0 text-[#DC2626]" size={28} />
        <div>
          <h1 className="text-2xl font-bold">Entrada de Estoque</h1>
          <p className="text-sm text-gray-500">
            Registre a entrada de ONTs e demais produtos. Cada entrada gera movimentacao no
            historico e itens com codigo de tombamento para produtos rastreados.
          </p>
        </div>
      </div>

      {products.length === 0 && (
        <div className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Nenhum produto ativo cadastrado.{' '}
          <Link href="/estoque/produtos/novo" className="text-[#DC2626] hover:underline">
            Cadastre um produto
          </Link>{' '}
          antes de dar entrada.
        </div>
      )}

      {locations.length === 0 && (
        <div className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Nenhum local ativo cadastrado.{' '}
          <Link href="/estoque/locais" className="text-[#DC2626] hover:underline">
            Cadastre um local
          </Link>{' '}
          antes de dar entrada.
        </div>
      )}

      {success && (
        <div className="mb-6 rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-4">
          <div className="mb-2 flex items-center gap-2 font-medium text-green-400">
            <CheckCircle2 size={18} />
            Entrada registrada com sucesso
          </div>
          <p className="text-sm text-gray-300">
            {success.type === 'serial'
              ? `${success.quantity} item(ns) criado(s). Imprima ou baixe o QR Code de tombamento para colar no equipamento.`
              : `${success.quantity} unidade(s) registradas por quantidade.`}
          </p>
          {success.items.length > 0 && (
            <>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {success.items.map((item) => (
                  <StockTombamentoQrLabel
                    key={item.id}
                    itemId={item.id}
                    tombamentoCode={item.tombamento_code}
                    productName={success.productName}
                    serialNumber={item.serial_number}
                    compact
                  />
                ))}
              </div>
              {success.items.length > 1 && (
                <button
                  type="button"
                  onClick={handlePrintAllLabels}
                  className={`${stockBtnSecondary} mt-4`}
                >
                  <Printer size={14} />
                  Imprimir todas as etiquetas
                </button>
              )}
            </>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/estoque/relatorios/movimentacoes" className={stockBtnSecondary}>
              Ver movimentacoes
            </Link>
            <Link href="/estoque/relatorios/saldo" className={stockBtnSecondary}>
              Ver saldo
            </Link>
            <button type="button" onClick={resetForm} className={stockBtnPrimary}>
              Nova entrada
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="max-w-2xl space-y-4 rounded-lg border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]"
      >
        <div>
          <StockFieldLabel>Produto</StockFieldLabel>
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className={stockSelectClass}
            required
          >
            <option value="">Selecione...</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.category ? ` (${p.category})` : ''}
              </option>
            ))}
          </select>
          {selectedProduct && (
            <p className={stockHelpText}>
              {tracksSerial
                ? 'Produto rastreado — sera gerado codigo de tombamento e QR Code por unidade.'
                : 'Produto por quantidade — entrada registrada sem item individual.'}
            </p>
          )}
        </div>

        <div>
          <StockFieldLabel>Local de destino</StockFieldLabel>
          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className={stockSelectClass}
            required
          >
            <option value="">Selecione...</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <StockFieldLabel>Tipo de entrada</StockFieldLabel>
          <select
            value={movementType}
            onChange={(e) =>
              setMovementType(e.target.value as 'entrada_compra' | 'entrada_correcao')
            }
            className={stockSelectClass}
          >
            <option value="entrada_compra">{STOCK_MOVEMENT_TYPE_LABELS.entrada_compra}</option>
            <option value="entrada_correcao">{STOCK_MOVEMENT_TYPE_LABELS.entrada_correcao}</option>
          </select>
        </div>

        <div>
          <StockFieldLabel>Quantidade</StockFieldLabel>
          <input
            type="number"
            min={1}
            max={500}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className={stockInputClass}
            required
          />
        </div>

        {tracksSerial && (
          <div>
            <StockFieldLabel>Numeros de serie (opcional)</StockFieldLabel>
            <textarea
              value={serialLines}
              onChange={(e) => setSerialLines(e.target.value)}
              rows={Math.min(Math.max(parseInt(quantity, 10) || 1, 3), 8)}
              placeholder={'Um numero de serie por linha\nEx: HWTCC4A1B2C3'}
              className={stockInputClass}
            />
            <p className={stockHelpText}>
              Se informar, deve haver uma linha para cada unidade da quantidade.
            </p>
          </div>
        )}

        <div>
          <StockFieldLabel>Data da entrada (opcional)</StockFieldLabel>
          <input
            type="date"
            value={occurredAt}
            onChange={(e) => setOccurredAt(e.target.value)}
            className={stockInputClass}
          />
        </div>

        <div>
          <StockFieldLabel>Observacoes (opcional)</StockFieldLabel>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className={stockInputClass}
          />
        </div>

        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}

        <div className="flex gap-2 pt-2">
          <button
            type="submit"
            disabled={submitting || products.length === 0 || locations.length === 0}
            className={stockBtnPrimary}
          >
            {submitting ? <Loader2 className="animate-spin" size={16} /> : null}
            Registrar entrada
          </button>
        </div>
      </form>
    </div>
  );
}
