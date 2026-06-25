'use client';

import { useEffect, useState } from 'react';
import { Download, Loader2, Printer } from 'lucide-react';
import { fetchStockItemQrCode } from '@/lib/stock-api';
import {
  downloadStockItemQrCode,
  printStockTombamentoLabels,
  type StockLabelData,
} from '@/lib/stock-qrcode.util';
import { stockBtnSecondary } from './StockUi';

type Props = StockLabelData & {
  compact?: boolean;
};

export default function StockTombamentoQrLabel({
  itemId,
  tombamentoCode,
  productName,
  serialNumber,
  compact = false,
}: Props) {
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    setLoading(true);
    setError('');

    fetchStockItemQrCode(itemId)
      .then(({ data }) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(data);
        setQrUrl(objectUrl);
      })
      .catch(() => {
        if (!active) return;
        setError('Nao foi possivel carregar o QR Code.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [itemId]);

  const handleDownload = async () => {
    try {
      await downloadStockItemQrCode(itemId, tombamentoCode);
    } catch {
      alert('Erro ao baixar o QR Code.');
    }
  };

  const handlePrint = async () => {
    try {
      await printStockTombamentoLabels([
        { itemId, tombamentoCode, productName, serialNumber },
      ]);
    } catch {
      alert('Erro ao imprimir a etiqueta.');
    }
  };

  return (
    <div
      className={`rounded-lg border border-gray-200 bg-white text-center dark:border-gray-800 dark:bg-[#0a0a0a] ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="mb-2 flex min-h-[140px] items-center justify-center">
        {loading ? (
          <Loader2 className="animate-spin text-gray-400" size={28} />
        ) : error ? (
          <p className="text-xs text-red-400">{error}</p>
        ) : qrUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={qrUrl}
            alt={`QR Code ${tombamentoCode}`}
            className="h-36 w-36 rounded bg-white p-1"
          />
        ) : null}
      </div>

      <p className="font-mono text-sm font-semibold">{tombamentoCode}</p>
      {productName && (
        <p className="mt-1 text-xs text-gray-500">{productName}</p>
      )}
      {serialNumber && (
        <p className="mt-0.5 text-xs text-gray-400">SN: {serialNumber}</p>
      )}

      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={handleDownload}
          disabled={loading || !!error}
          className={stockBtnSecondary}
        >
          <Download size={14} />
          Baixar PNG
        </button>
        <button
          type="button"
          onClick={handlePrint}
          disabled={loading || !!error}
          className={stockBtnSecondary}
        >
          <Printer size={14} />
          Imprimir etiqueta
        </button>
      </div>
    </div>
  );
}
