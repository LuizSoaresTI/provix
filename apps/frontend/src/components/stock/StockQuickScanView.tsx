'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Camera, ScanLine } from 'lucide-react';
import { extractTombamentoCode } from '@/lib/stock-scan.util';
import StockItemScanPanel from '@/components/stock/StockItemScanPanel';
import StockCameraScanner from '@/components/stock/StockCameraScanner';
import {
  StockFieldLabel,
  StockModal,
  stockBtnPrimary,
  stockBtnSecondary,
  stockInputClass,
} from '@/components/stock/StockUi';

export default function StockQuickScanView() {
  const searchParams = useSearchParams();
  const [input, setInput] = useState('');
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const raw = searchParams.get('codigo');
    if (!raw) return;
    const code = extractTombamentoCode(raw) || raw.trim();
    if (code) setActiveCode(code);
  }, [searchParams]);

  useEffect(() => {
    if (!cameraOpen) {
      inputRef.current?.focus();
    }
  }, [cameraOpen]);

  const processScan = useCallback((raw: string) => {
    const trimmed = raw.replace(/[\x00-\x1F\x7F]/g, '').trim();
    if (!trimmed) return;
    const code = extractTombamentoCode(trimmed) || trimmed;
    setActiveCode(code);
    setInput('');
    setCameraOpen(false);
  }, []);

  const readInputValue = () => inputRef.current?.value ?? input;

  const handleScan = (e: React.FormEvent) => {
    e.preventDefault();
    processScan(readInputValue());
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    processScan(e.currentTarget.value);
  };

  const handleActionComplete = () => {
    setActiveCode(null);
    setInput('');
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Leitura Rapida</h1>
        <p className="mt-1 text-sm text-gray-500">
          Use o leitor USB/Bluetooth, a camera do celular, ou cole a URL/codigo e pressione Enter.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCameraOpen(true)}
          className={stockBtnPrimary}
        >
          <Camera size={16} />
          Ler com camera
        </button>
      </div>

      <form
        onSubmit={handleScan}
        className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111]"
      >
        <StockFieldLabel>Codigo ou URL do item</StockFieldLabel>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            ref={inputRef}
            name="scan"
            autoFocus
            autoComplete="off"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="BFLI-000001 ou https://app.provixisp.com.br/e/BFLI-000001"
            className={stockInputClass}
          />
          <button type="submit" className={`${stockBtnPrimary} justify-center sm:shrink-0`}>
            <ScanLine size={16} />
            Buscar
          </button>
        </div>
      </form>

      <StockItemScanPanel
        key={activeCode ?? 'idle'}
        tombamentoCode={activeCode}
        onActionComplete={handleActionComplete}
        compact
      />

      <StockModal
        open={cameraOpen}
        title="Ler QR Code com camera"
        onClose={() => setCameraOpen(false)}
        wide
      >
        {cameraOpen && (
          <StockCameraScanner
            onScan={processScan}
            onError={() => {
              /* mensagem exibida no proprio scanner */
            }}
          />
        )}
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={() => setCameraOpen(false)} className={stockBtnSecondary}>
            Cancelar
          </button>
        </div>
      </StockModal>
    </div>
  );
}
