'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { revokePdfObjectUrl } from '@/lib/pdf-blob-response';

type Props = {
  open: boolean;
  title: string;
  pdfUrl: string | null;
  loading?: boolean;
  error?: string;
  filename?: string;
  onClose: () => void;
};

export function PdfViewerModal({
  open,
  title,
  pdfUrl,
  loading = false,
  error = '',
  filename = 'documento.pdf',
  onClose,
}: Props) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!open) return;
    return () => {
      revokePdfObjectUrl(pdfUrl);
    };
  }, [open, pdfUrl]);

  if (!open) return null;

  const handlePrint = () => {
    try {
      iframeRef.current?.contentWindow?.print();
    } catch {
      /* visualizador do navegador */
    }
  };

  const handleDownload = () => {
    if (!pdfUrl) return;
    const anchor = document.createElement('a');
    anchor.href = pdfUrl;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-[#111111]">
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <h3 className="font-semibold">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <button
            type="button"
            onClick={handlePrint}
            disabled={!pdfUrl || loading}
            className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            Imprimir PDF
          </button>
          {pdfUrl && (
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-[#DC2626] px-4 py-2 text-sm font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950"
            >
              Abrir em nova aba
            </a>
          )}
          <button
            type="button"
            onClick={handleDownload}
            disabled={!pdfUrl || loading}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700 disabled:opacity-50"
          >
            Baixar PDF
          </button>
        </div>

        <div className="flex-1 overflow-hidden p-4">
          {loading && (
            <p className="text-sm text-gray-500">Gerando PDF...</p>
          )}
          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
              {error}
            </p>
          )}
          {pdfUrl && !loading && !error && (
            <iframe
              ref={iframeRef}
              title={title}
              src={pdfUrl}
              className="h-full w-full rounded-lg border border-gray-200 bg-white dark:border-gray-700"
            />
          )}
        </div>
      </div>
    </div>
  );
}
