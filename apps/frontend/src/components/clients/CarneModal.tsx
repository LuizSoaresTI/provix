'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { previewCarne, generateCarne, getCarnePdf } from '@/lib/api';
import { updateContractStatus } from '@/lib/isp-api';
import { CarneCover, type CarneCoverData } from '@/components/clients/CarneCover';
import { PdfViewerModal } from '@/components/common/PdfViewerModal';
import { blobFromApiResponse, apiErrorMessage, createPdfObjectUrl, revokePdfObjectUrl } from '@/lib/pdf-blob-response';

type Parcela = {
  numero: number;
  due_date: string;
  amount: number;
  is_proportional: boolean;
};

type PreviewData = {
  contract_id: number;
  client_name: string;
  plan_name: string;
  monthly_amount: number;
  due_day: number;
  months: number;
  parcelas: Parcela[];
  total_value: number;
  is_proportional: boolean;
  first_due_date: string;
  activation_date: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  contractId: number | string;
  clientId?: string;
  clientName: string;
  planName?: string;
  mode: 'activate' | 'manual';
  onSuccess?: () => void;
  onActivated?: (data: any) => void;
};

const fmt = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

export function CarneModal({
  open,
  onClose,
  contractId,
  clientId,
  clientName,
  planName,
  mode,
  onSuccess,
  onActivated,
}: Props) {
  const [step, setStep] = useState<'config' | 'preview' | 'success'>('config');
  const [wantCarne, setWantCarne] = useState(true);
  const [months, setMonths] = useState(6);
  const [customMonths, setCustomMonths] = useState('');
  const [monthMode, setMonthMode] = useState<'6' | '12' | 'custom'>('6');
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [cover, setCover] = useState<CarneCoverData | null>(null);
  const [invoiceIds, setInvoiceIds] = useState<number[]>([]);
  const [parcelasPix, setParcelasPix] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resultMessage, setResultMessage] = useState('');
  const [pdfViewer, setPdfViewer] = useState<{
    url: string | null;
    loading: boolean;
    error: string;
    title?: string;
    filename?: string;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setStep('config');
      setWantCarne(true);
      setMonths(6);
      setMonthMode('6');
      setCustomMonths('');
      setPreview(null);
      setCover(null);
      setInvoiceIds([]);
      setParcelasPix([]);
      setError('');
      setResultMessage('');
    }
  }, [open]);

  const resolvedMonths = () => {
    if (monthMode === '6') return 6;
    if (monthMode === '12') return 12;
    const n = parseInt(customMonths, 10);
    return n >= 1 && n <= 24 ? n : 6;
  };

  const handlePreview = async () => {
    setBusy(true);
    setError('');
    try {
      const m = resolvedMonths();
      setMonths(m);
      const { data } = await previewCarne(contractId, m);
      setPreview(data);
      setStep('preview');
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao gerar preview');
    }
    setBusy(false);
  };

  const activateOnly = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await updateContractStatus(String(contractId), 'active');
      onActivated?.(r.data);
      onSuccess?.();
      onClose();
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao ativar contrato');
    }
    setBusy(false);
  };

  const confirmGenerate = async (alsoActivate: boolean) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (alsoActivate) {
        const r = await updateContractStatus(String(contractId), 'active');
        onActivated?.(r.data);
      }
      const m = resolvedMonths();
      const { data } = await generateCarne(contractId, m);
      setCover(data.cover);
      setInvoiceIds(data.invoice_ids || []);
      setParcelasPix(data.parcelas || []);
      setResultMessage(String(data.message || ''));
      setStep('success');
      onSuccess?.();
    } catch (e: any) {
      setError(e.response?.data?.message || 'Erro ao gerar carne');
    }
    setBusy(false);
  };

  const handlePrint = async (part: 'cover' | 'carne') => {
    setBusy(true);
    setError('');
    try {
      if (pdfViewer?.url) revokePdfObjectUrl(pdfViewer.url);
      setPdfViewer({
        url: null,
        loading: true,
        error: '',
        title: part === 'cover' ? `Capa do carne — ${clientName}` : `Carne — ${clientName}`,
        filename:
          part === 'cover'
            ? `capa-carne-contrato-${contractId}.pdf`
            : `carne-contrato-${contractId}.pdf`,
      });
      const blob = await blobFromApiResponse(await getCarnePdf(contractId, part));
      setPdfViewer({
        url: createPdfObjectUrl(blob),
        loading: false,
        error: '',
        title: part === 'cover' ? `Capa do carne — ${clientName}` : `Carne — ${clientName}`,
        filename:
          part === 'cover'
            ? `capa-carne-contrato-${contractId}.pdf`
            : `carne-contrato-${contractId}.pdf`,
      });
    } catch (e: unknown) {
      setPdfViewer({
        url: null,
        loading: false,
        error: await apiErrorMessage(e, 'Erro ao gerar PDF do carne'),
      });
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const inp =
    'px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm w-full';

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-lg max-h-[95vh] overflow-hidden flex flex-col">
        <div className="p-4 border-b border-gray-200 dark:border-gray-800">
          <h3 className="font-semibold">
            {mode === 'activate' ? `Ativar Contrato — ${planName || ''}` : 'Gerar Carne de Pagamento'}
          </h3>
          {mode === 'activate' && (
            <p className="text-sm text-gray-500 mt-1">{clientName}</p>
          )}
        </div>

        <div className="overflow-y-auto p-4 flex-1">
          {error && (
            <div className="mb-3 p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">
              {error}
            </div>
          )}

          {step === 'config' && (
            <div className="space-y-4">
              {mode === 'activate' && (
                <>
                  <p className="text-sm font-medium">Deseja gerar o carne de pagamento?</p>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      checked={wantCarne}
                      onChange={() => setWantCarne(true)}
                    />
                    Sim, gerar automaticamente agora
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      checked={!wantCarne}
                      onChange={() => setWantCarne(false)}
                    />
                    Nao, vou gerar manualmente depois
                  </label>
                </>
              )}

              {(mode === 'manual' || wantCarne) && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Quantas parcelas?</p>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      checked={monthMode === '6'}
                      onChange={() => setMonthMode('6')}
                    />
                    6 meses
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      checked={monthMode === '12'}
                      onChange={() => setMonthMode('12')}
                    />
                    12 meses
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      checked={monthMode === 'custom'}
                      onChange={() => setMonthMode('custom')}
                    />
                    Personalizado:
                  </label>
                  {monthMode === 'custom' && (
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={customMonths}
                      onChange={(e) => setCustomMonths(e.target.value)}
                      className={inp}
                      placeholder="Numero de meses (1-24)"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {step === 'preview' && preview && (
            <div>
              <p className="text-sm font-medium mb-1">Preview do Carne — {preview.client_name}</p>
              <p className="text-xs text-gray-500 mb-3">
                Plano: {preview.plan_name} — {fmt(preview.monthly_amount)}/mes · Vencimento: dia{' '}
                {preview.due_day} · Ativacao:{' '}
                {new Date(preview.activation_date + 'T12:00:00').toLocaleDateString('pt-BR')}
              </p>
              <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-900">
                      <th className="p-2 text-left">Parcela</th>
                      <th className="p-2 text-left">Vencimento</th>
                      <th className="p-2 text-right">Valor</th>
                      <th className="p-2 text-left">Obs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.parcelas.map((p) => (
                      <tr key={p.numero} className="border-t border-gray-100 dark:border-gray-800">
                        <td className="p-2">{p.numero}</td>
                        <td className="p-2">
                          {new Date(p.due_date + 'T12:00:00').toLocaleDateString('pt-BR')}
                        </td>
                        <td className="p-2 text-right">{fmt(p.amount)}</td>
                        <td className="p-2 text-gray-500">
                          {p.is_proportional ? 'Proporcional' : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-sm font-medium mt-3 text-right">
                Total: {fmt(preview.total_value)} · {preview.months} parcelas
              </p>
            </div>
          )}

          {step === 'success' && cover && (
            <div>
              {/ficaram sem boleto|Falhas:/i.test(resultMessage) ? (
                <p className="text-sm font-medium text-amber-700 dark:text-amber-400 mb-3">
                  {resultMessage}
                </p>
              ) : (
                <>
                  <p className="text-sm font-medium text-green-700 dark:text-green-400 mb-3">
                    Carne gerado com sucesso!
                  </p>
                  <p className="text-sm text-center text-gray-500 mb-3">
                    {cover.months} parcelas geradas · Total: {fmt(cover.total_value)}
                  </p>
                </>
              )}
              <div className="border border-gray-200 rounded-lg overflow-hidden mb-3">
                <CarneCover data={cover} />
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-gray-200 dark:border-gray-800 flex flex-wrap gap-2 justify-end">
          {step === 'config' && (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="px-4 py-2 border rounded-lg text-sm disabled:opacity-50"
              >
                Cancelar
              </button>
              {mode === 'activate' && !wantCarne && (
                <button
                  type="button"
                  onClick={activateOnly}
                  disabled={busy}
                  className="px-4 py-2 bg-[#DC2626] text-white rounded-lg text-sm disabled:opacity-50"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : 'Ativar'}
                </button>
              )}
              {(mode === 'manual' || wantCarne) && (
                <>
                  <button
                    type="button"
                    onClick={handlePreview}
                    disabled={busy}
                    className="px-4 py-2 border border-[#DC2626] text-[#DC2626] rounded-lg text-sm disabled:opacity-50"
                  >
                    {busy ? <Loader2 size={14} className="animate-spin" /> : 'Ver Preview'}
                  </button>
                  {mode === 'activate' && (
                    <button
                      type="button"
                      onClick={activateOnly}
                      disabled={busy}
                      className="px-4 py-2 border rounded-lg text-sm disabled:opacity-50"
                    >
                      Ativar sem carne
                    </button>
                  )}
                </>
              )}
            </>
          )}

          {step === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => setStep('config')}
                disabled={busy}
                className="px-4 py-2 border rounded-lg text-sm disabled:opacity-50"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => confirmGenerate(mode === 'activate')}
                disabled={busy}
                className="px-4 py-2 bg-[#DC2626] text-white rounded-lg text-sm disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : mode === 'activate' ? (
                  'Confirmar e Ativar'
                ) : (
                  'Confirmar e Gerar'
                )}
              </button>
            </>
          )}

          {step === 'success' && (
            <>
              <button
                type="button"
                onClick={() => handlePrint('cover')}
                disabled={busy}
                className="px-4 py-2 border rounded-lg text-sm disabled:opacity-50"
              >
                Imprimir Capa
              </button>
              <button
                type="button"
                onClick={() => handlePrint('carne')}
                disabled={busy}
                className="px-4 py-2 bg-[#DC2626] text-white rounded-lg text-sm disabled:opacity-50"
              >
                Imprimir Carne
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border rounded-lg text-sm"
              >
                Fechar
              </button>
            </>
          )}
        </div>
      </div>

      <PdfViewerModal
        open={Boolean(pdfViewer)}
        title={pdfViewer?.title || `Carne — ${clientName}`}
        pdfUrl={pdfViewer?.url || null}
        loading={pdfViewer?.loading}
        error={pdfViewer?.error}
        filename={pdfViewer?.filename || `carne-contrato-${contractId}.pdf`}
        onClose={() => {
          if (pdfViewer?.url) revokePdfObjectUrl(pdfViewer.url);
          setPdfViewer(null);
        }}
      />
    </div>
  );
}
