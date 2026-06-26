'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload, Loader2, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getClientContracts } from '@/lib/isp-api';
import {
  previewEfiImport,
  commitEfiImport,
  type EfiImportPreviewRow,
  type EfiImportCommitLine,
} from '@/lib/invoices-api';
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge';

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pendente' },
  { value: 'paid', label: 'Pago' },
  { value: 'overdue', label: 'Vencido' },
  { value: 'cancelled', label: 'Cancelado' },
] as const;

type ContractOption = {
  id: number;
  status: string;
  pppoe_username?: string;
  plan_name?: string;
};

type RowState = {
  preview: EfiImportPreviewRow;
  selected: boolean;
  contractId: number | null;
  status: string;
  contracts: ContractOption[];
  contractsLoading: boolean;
};

function apiErrorMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

function fmtMoney(v: number | null | undefined) {
  if (v == null) return '-';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
}

function fmtDate(value: string | null | undefined) {
  if (!value) return '-';
  const d = new Date(value.includes('T') ? value : `${value}T12:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('pt-BR');
}

function isRowReady(row: RowState): boolean {
  const p = row.preview.proposed;
  return !!(
    row.preview.client?.id &&
    row.contractId &&
    row.status &&
    row.status !== 'revisar' &&
    p.gateway_charge_id &&
    p.reference_month &&
    p.due_date &&
    p.amount != null
  );
}

function buildCommitLine(row: RowState): EfiImportCommitLine | null {
  if (!isRowReady(row)) return null;
  const p = row.preview.proposed;
  return {
    row_index: row.preview.row_index,
    client_id: row.preview.client!.id,
    contract_id: row.contractId!,
    gateway_charge_id: String(p.gateway_charge_id),
    reference_month: String(p.reference_month),
    amount: Number(p.amount),
    total: Number(p.total ?? p.amount),
    discount: Number(p.discount ?? 0),
    fine: Number(p.fine ?? 0),
    interest: Number(p.interest ?? 0),
    status: row.status as EfiImportCommitLine['status'],
    due_date: String(p.due_date),
    boleto_barcode: p.boleto_barcode,
    paid_at: row.status === 'paid' ? p.paid_at : null,
  };
}

export default function EfiImportPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const canImport = user?.role === 'admin' || user?.role === 'financial';

  const [dragOver, setDragOver] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const [summary, setSummary] = useState<{ total_rows: number; importable_rows: number } | null>(null);
  const [rows, setRows] = useState<RowState[]>([]);
  const [commitResult, setCommitResult] = useState<{
    imported_count: number;
    skipped_count: number;
    error_count: number;
    imported: Array<{ invoice_id: number; gateway_charge_id: string }>;
    skipped: Array<{ gateway_charge_id: string; reason: string }>;
    errors: Array<{ gateway_charge_id?: string; reason: string }>;
  } | null>(null);

  const selectedCount = useMemo(
    () => rows.filter((r) => r.selected && isRowReady(r)).length,
    [rows],
  );

  const loadContracts = useCallback(async (clientId: number) => {
    const { data } = await getClientContracts(String(clientId));
    return (Array.isArray(data) ? data : []) as ContractOption[];
  }, []);

  const initRows = useCallback(async (previewRows: EfiImportPreviewRow[]) => {
    const initial: RowState[] = previewRows.map((preview) => ({
      preview,
      selected: preview.can_import,
      contractId: preview.contract?.id ?? null,
      status: preview.status_mapped,
      contracts: [],
      contractsLoading: !!preview.client?.id,
    }));
    setRows(initial);

    await Promise.all(
      initial.map(async (row, index) => {
        if (!row.preview.client?.id) return;
        try {
          const contracts = await loadContracts(row.preview.client.id);
          setRows((prev) => {
            const next = [...prev];
            if (!next[index]) return prev;
            const suggested = next[index].contractId;
            const contractId =
              suggested && contracts.some((c) => c.id === suggested)
                ? suggested
                : contracts[0]?.id ?? null;
            next[index] = {
              ...next[index],
              contracts,
              contractsLoading: false,
              contractId,
            };
            return next;
          });
        } catch {
          setRows((prev) => {
            const next = [...prev];
            if (!next[index]) return prev;
            next[index] = { ...next[index], contractsLoading: false };
            return next;
          });
        }
      }),
    );
  }, [loadContracts]);

  const processFile = async (file: File) => {
    setError('');
    setCommitResult(null);
    setSummary(null);
    setRows([]);
    setFileName(file.name);
    setLoadingPreview(true);
    try {
      const { data } = await previewEfiImport(file);
      setSummary({ total_rows: data.total_rows, importable_rows: data.importable_rows });
      await initRows(data.rows || []);
    } catch (e: unknown) {
      setError(apiErrorMessage(e, 'Nao foi possivel ler o arquivo XLS.'));
      setFileName('');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleFileInput = (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    processFile(file);
  };

  const updateRow = (index: number, patch: Partial<RowState>) => {
    setRows((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  };

  const handleCommit = async () => {
    const lines = rows
      .filter((r) => r.selected)
      .map(buildCommitLine)
      .filter((l): l is EfiImportCommitLine => l != null);

    if (lines.length === 0) {
      setError('Selecione ao menos uma linha valida para importar.');
      return;
    }

    if (!confirm(`Confirmar importacao de ${lines.length} fatura(s)?`)) return;

    setCommitting(true);
    setError('');
    try {
      const { data } = await commitEfiImport(lines);
      setCommitResult(data);
    } catch (e: unknown) {
      setError(apiErrorMessage(e, 'Nao foi possivel concluir a importacao.'));
    } finally {
      setCommitting(false);
    }
  };

  useEffect(() => {
    if (!authLoading && user && !canImport) {
      router.replace('/financeiro');
    }
  }, [authLoading, user, canImport, router]);

  if (authLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  if (!canImport) return null;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Importar Boletos Efi</h1>
          <p className="text-sm text-gray-500 mt-1">
            Envie o Relatorio Expresso (.xls) da Efi/Gerencianet para previa antes de gravar.
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.push('/financeiro')}
          className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
        >
          Voltar para Titulos
        </button>
      </div>

      <div
        className={`mb-6 rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
          dragOver
            ? 'border-[#DC2626] bg-red-50/50 dark:bg-red-950/20'
            : 'border-gray-300 dark:border-gray-700 bg-white dark:bg-[#111111]'
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFileInput(e.dataTransfer.files);
        }}
      >
        <Upload size={32} className="mx-auto mb-3 text-gray-400" />
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-2">
          Arraste o arquivo XLS aqui ou clique para selecionar
        </p>
        <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium cursor-pointer">
          <FileSpreadsheet size={16} />
          Selecionar arquivo
          <input
            type="file"
            accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => handleFileInput(e.target.files)}
          />
        </label>
        {fileName && (
          <p className="mt-3 text-xs text-gray-500">Arquivo: {fileName}</p>
        )}
      </div>

      {loadingPreview && (
        <div className="flex items-center justify-center gap-2 py-10 text-gray-500">
          <Loader2 size={20} className="animate-spin" />
          Processando previa do arquivo...
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {summary && !loadingPreview && (
        <p className="mb-4 text-sm text-gray-500">
          {summary.total_rows} linha(s) no arquivo — {summary.importable_rows} pronta(s) para importacao automatica
        </p>
      )}

      {rows.length > 0 && !loadingPreview && (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#111111] mb-6">
          <table className="w-full text-sm min-w-[960px]">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#0a0a0a]">
                <th className="p-3 text-left">Importar</th>
                <th className="p-3 text-left">Nome (XLS)</th>
                <th className="p-3 text-left">Cliente</th>
                <th className="p-3 text-left">Contrato</th>
                <th className="p-3 text-left">Status</th>
                <th className="p-3 text-right">Valor</th>
                <th className="p-3 text-left">Vencimento</th>
                <th className="p-3 text-left">Avisos</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const ready = isRowReady(row);
                const alertRow = !row.preview.client || row.status === 'revisar' || row.preview.warnings.length > 0;
                return (
                  <tr
                    key={row.preview.row_index}
                    className={`border-b border-gray-100 dark:border-gray-800 last:border-0 ${
                      alertRow ? 'bg-orange-50/80 dark:bg-orange-950/20' : ''
                    }`}
                  >
                    <td className="p-3 align-top">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        disabled={!ready}
                        onChange={(e) => updateRow(index, { selected: e.target.checked })}
                        title={ready ? 'Importar esta linha' : 'Resolva cliente, contrato e status antes de importar'}
                      />
                    </td>
                    <td className="p-3 align-top">
                      <div className="font-medium">{row.preview.nome || '-'}</div>
                      <div className="text-xs text-gray-500 font-mono">{row.preview.documento || '-'}</div>
                    </td>
                    <td className="p-3 align-top">
                      {row.preview.client ? (
                        <div>
                          <div className="font-medium">{row.preview.client.name}</div>
                          <div className="text-xs text-gray-500">ID #{row.preview.client.id}</div>
                        </div>
                      ) : (
                        <span className="text-[#DC2626] font-medium flex items-center gap-1">
                          <AlertTriangle size={14} />
                          Cliente nao encontrado
                        </span>
                      )}
                    </td>
                    <td className="p-3 align-top min-w-[180px]">
                      {!row.preview.client ? (
                        <span className="text-gray-400">-</span>
                      ) : row.contractsLoading ? (
                        <span className="text-gray-500 text-xs">Carregando...</span>
                      ) : row.contracts.length > 1 ? (
                        <select
                          value={row.contractId ?? ''}
                          onChange={(e) => updateRow(index, { contractId: Number(e.target.value) || null })}
                          className="w-full px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs"
                        >
                          <option value="">Selecione</option>
                          {row.contracts.map((c) => (
                            <option key={c.id} value={c.id}>
                              #{c.id} — {c.pppoe_username || c.plan_name || c.status}
                            </option>
                          ))}
                        </select>
                      ) : row.contracts.length === 1 ? (
                        <span>#{row.contracts[0].id}</span>
                      ) : (
                        <span className="text-[#DC2626] text-xs font-medium">Sem contrato</span>
                      )}
                    </td>
                    <td className="p-3 align-top min-w-[140px]">
                      {row.preview.status_mapped === 'revisar' ? (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 text-[#F97316] font-medium text-xs">
                            <AlertTriangle size={14} />
                            Revisar ({row.preview.status_raw || 'desconhecido'})
                          </span>
                          <select
                            value={row.status === 'revisar' ? '' : row.status}
                            onChange={(e) => updateRow(index, { status: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-orange-300 dark:border-orange-800 bg-white dark:bg-gray-900 text-xs"
                          >
                            <option value="">Escolha o status</option>
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <InvoiceStatusBadge status={row.status} />
                          <select
                            value={row.status}
                            onChange={(e) => updateRow(index, { status: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs"
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </td>
                    <td className="p-3 align-top text-right font-medium">
                      {fmtMoney(row.preview.proposed.total ?? row.preview.proposed.amount)}
                    </td>
                    <td className="p-3 align-top">{fmtDate(row.preview.proposed.due_date)}</td>
                    <td className="p-3 align-top text-xs text-gray-600 dark:text-gray-400 max-w-[200px]">
                      {row.preview.warnings.length > 0 ? (
                        <ul className="list-disc pl-4 space-y-0.5">
                          {row.preview.warnings.map((w) => (
                            <li key={w}>{w}</li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-green-600 dark:text-green-400">OK</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > 0 && !loadingPreview && !commitResult && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleCommit}
            disabled={committing || selectedCount === 0}
            className="px-5 py-2.5 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2"
          >
            {committing && <Loader2 size={16} className="animate-spin" />}
            Confirmar Importacao ({selectedCount})
          </button>
        </div>
      )}

      {commitResult && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#111111] p-5 space-y-3">
          <h2 className="font-semibold text-lg">Resultado da importacao</h2>
          <p className="text-sm">
            Importadas: <strong>{commitResult.imported_count}</strong> — Puladas (duplicadas):{' '}
            <strong>{commitResult.skipped_count}</strong> — Erros: <strong>{commitResult.error_count}</strong>
          </p>
          {commitResult.skipped.length > 0 && (
            <div className="text-sm">
              <p className="font-medium mb-1">Puladas:</p>
              <ul className="list-disc pl-5 text-gray-600 dark:text-gray-400">
                {commitResult.skipped.map((s) => (
                  <li key={s.gateway_charge_id}>{s.gateway_charge_id}: {s.reason}</li>
                ))}
              </ul>
            </div>
          )}
          {commitResult.errors.length > 0 && (
            <div className="text-sm text-red-600 dark:text-red-400">
              <p className="font-medium mb-1">Erros:</p>
              <ul className="list-disc pl-5">
                {commitResult.errors.map((e, i) => (
                  <li key={`${e.gateway_charge_id || 'err'}-${i}`}>{e.gateway_charge_id || 'linha'}: {e.reason}</li>
                ))}
              </ul>
            </div>
          )}
          <button
            type="button"
            onClick={() => router.push('/financeiro')}
            className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            Voltar para Titulos
          </button>
        </div>
      )}
    </div>
  );
}
