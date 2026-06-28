'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Upload, Loader2, FileArchive, AlertTriangle, CheckCircle2, ExternalLink } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getProviders } from '@/lib/providers-api';
import {
  uploadMkauthMaz,
  previewMkauthImport,
  commitMkauthImport,
  type MkauthPreviewResponse,
  type MkauthCommitResponse,
} from '@/lib/mkauth-import-api';
import { Provider } from '@/types';

function apiErrorMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export default function MkauthImportPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isSuperAdmin, loading: authLoading } = useAuth();

  const [providers, setProviders] = useState<Provider[]>([]);
  const [slug, setSlug] = useState(searchParams.get('slug') || '');
  const [file, setFile] = useState<File | null>(null);
  const [importId, setImportId] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<MkauthPreviewResponse | null>(null);
  const [approvedPlans, setApprovedPlans] = useState<Set<string>>(new Set());
  const [commitResult, setCommitResult] = useState<MkauthCommitResponse | null>(null);
  const [forcar, setForcar] = useState(false);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [authLoading, isSuperAdmin, router]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    getProviders({ limit: 200 })
      .then((r) => setProviders(r.data.data || []))
      .catch(() => setProviders([]));
  }, [isSuperAdmin]);

  useEffect(() => {
    const q = searchParams.get('slug');
    if (q) setSlug(q);
  }, [searchParams]);

  const selectedProvider = useMemo(
    () => providers.find((p) => p.slug === slug) || null,
    [providers, slug],
  );

  const togglePlanApproval = (name: string) => {
    setApprovedPlans((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleFile = (f: File | null) => {
    setFile(f);
    setImportId(null);
    setPreview(null);
    setCommitResult(null);
    setError('');
  };

  const handleUpload = async () => {
    if (!file) {
      setError('Selecione um arquivo .maz');
      return;
    }
    setUploading(true);
    setError('');
    setUploadPct(0);
    try {
      const { data } = await uploadMkauthMaz(file, setUploadPct);
      setImportId(data.importId);
    } catch (err) {
      setError(apiErrorMessage(err, 'Falha no upload do .maz'));
    } finally {
      setUploading(false);
    }
  };

  const handlePreview = async () => {
    if (!importId || !slug) {
      setError('Selecione o provedor e envie o .maz antes da previa');
      return;
    }
    setLoadingPreview(true);
    setError('');
    setCommitResult(null);
    try {
      const { data } = await previewMkauthImport(importId, slug);
      setPreview(data);
      setApprovedPlans(new Set());
    } catch (err) {
      setError(apiErrorMessage(err, 'Falha ao gerar previa'));
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleCommit = async () => {
    if (!importId || !slug || !preview) return;
    setCommitting(true);
    setError('');
    try {
      const { data } = await commitMkauthImport(importId, {
        slug,
        aprovarPlanos: Array.from(approvedPlans),
        forcar,
      });
      setCommitResult(data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Falha ao confirmar importacao'));
    } finally {
      setCommitting(false);
    }
  };

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  }, []);

  if (authLoading || !isSuperAdmin) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Importar MK-Auth</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Envie o backup .maz, gere a previa e confirme a importacao no provedor de destino.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-3 text-sm text-red-700 dark:text-red-300">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="border border-border rounded-xl p-5 bg-card space-y-3">
        <h2 className="font-semibold">1. Provedor de destino</h2>
        <select
          value={slug}
          onChange={(e) => {
            setSlug(e.target.value);
            setPreview(null);
            setCommitResult(null);
          }}
          className="w-full max-w-md px-3 py-2 rounded-md border border-border bg-background text-sm"
        >
          <option value="">Selecione...</option>
          {providers.map((p) => (
            <option key={p.id} value={p.slug}>
              {p.company_name} ({p.slug}) — {p.status}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          Precisa de um provedor novo?{' '}
          <Link href="/provedores/novo?return=/super-admin/mkauth-import" className="text-primary hover:underline">
            Criar provedor
          </Link>
        </p>
        {selectedProvider && preview?.existing_counts && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Dados atuais: clients={preview.existing_counts.clients}, contracts={preview.existing_counts.contracts}, invoices={preview.existing_counts.invoices}
          </p>
        )}
      </section>

      <section className="border border-border rounded-xl p-5 bg-card space-y-3">
        <h2 className="font-semibold">2. Arquivo .maz</h2>
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          className="border-2 border-dashed border-border rounded-lg p-8 text-center hover:border-primary/50 transition-colors"
        >
          <FileArchive className="mx-auto mb-2 text-muted-foreground" size={32} />
          <p className="text-sm text-muted-foreground mb-3">
            Arraste o .maz aqui ou selecione o arquivo
          </p>
          <input
            type="file"
            accept=".maz"
            className="text-sm"
            onChange={(e) => handleFile(e.target.files?.[0] || null)}
          />
          {file && <p className="text-xs mt-2 text-foreground">{file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)</p>}
        </div>
        {uploading && (
          <div className="w-full bg-muted rounded-full h-2">
            <div className="bg-primary h-2 rounded-full transition-all" style={{ width: `${uploadPct}%` }} />
          </div>
        )}
        <button
          type="button"
          disabled={!file || uploading}
          onClick={handleUpload}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-md text-sm font-medium disabled:opacity-50"
        >
          {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
          Enviar .maz
        </button>
        {importId && (
          <p className="text-xs text-green-600 dark:text-green-400">
            Upload OK — importId: {importId.slice(0, 8)}... ({importId ? 'pronto para previa' : ''})
          </p>
        )}
      </section>

      <section className="border border-border rounded-xl p-5 bg-card space-y-3">
        <h2 className="font-semibold">3. Previa</h2>
        <button
          type="button"
          disabled={!importId || !slug || loadingPreview}
          onClick={handlePreview}
          className="flex items-center gap-2 px-4 py-2 border border-border rounded-md text-sm font-medium hover:bg-accent disabled:opacity-50"
        >
          {loadingPreview ? <Loader2 size={16} className="animate-spin" /> : null}
          Gerar Previa
        </button>

        {preview && (
          <div className="space-y-4 mt-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              {[
                ['NAS', preview.counts.nas_mapped],
                ['Planos', preview.counts.plans_importable],
                ['Clientes', preview.counts.clients_mapped],
                ['Contratos', preview.counts.contracts_mapped],
                ['Faturas', preview.counts.invoices_mapped],
                ['POPs', preview.counts.pops_mapped],
              ].map(([label, val]) => (
                <div key={String(label)} className="border border-border rounded-lg p-3">
                  <span className="text-muted-foreground text-xs">{label}</span>
                  <p className="text-xl font-bold">{val}</p>
                </div>
              ))}
            </div>

            {preview.provider_gateway && (
              <div className="border border-border rounded-lg p-3 text-sm space-y-1">
                <h3 className="font-medium">Gateway de cobranca (sis_boleto)</h3>
                <p>
                  Resolvido:{' '}
                  <strong>{preview.provider_gateway.resolved || 'nao identificado (faturas com gateway NULL)'}</strong>
                </p>
                <p className="text-xs text-muted-foreground">
                  Fonte: {preview.provider_gateway.source}
                  {preview.provider_gateway.dominant_account_id
                    ? ` — conta dominante #${preview.provider_gateway.dominant_account_id}`
                    : ''}
                </p>
                {preview.invoices_by_gateway && Object.keys(preview.invoices_by_gateway).length > 0 && (
                  <p className="text-xs">
                    Faturas por gateway:{' '}
                    {Object.entries(preview.invoices_by_gateway)
                      .map(([gw, n]) => `${gw}=${n}`)
                      .join(', ')}
                  </p>
                )}
                {(preview.counts.invoices_without_gateway ?? 0) > 0 && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    {preview.counts.invoices_without_gateway} fatura(s) sem gateway identificado (serao gravadas com NULL)
                  </p>
                )}
              </div>
            )}

            {preview.plans_for_review.length > 0 && (
              <div>
                <h3 className="text-sm font-medium mb-2">Planos para revisao ({preview.plans_for_review.length})</h3>
                <ul className="space-y-2 text-sm">
                  {preview.plans_for_review.map((plan) => (
                    <li key={plan.name} className="flex items-start gap-2 border border-border rounded-md p-2">
                      <input
                        type="checkbox"
                        checked={approvedPlans.has(plan.name)}
                        onChange={() => togglePlanApproval(plan.name)}
                        className="mt-1"
                      />
                      <div>
                        <span className="font-medium">{plan.name}</span>
                        <p className="text-xs text-muted-foreground">{plan.reason}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.clients_without_nas.length > 0 && (
              <div>
                <h3 className="text-sm font-medium mb-2">
                  Clientes sem NAS resolvido ({preview.clients_without_nas.length})
                </h3>
                <ul className="text-sm space-y-1 max-h-40 overflow-y-auto border border-border rounded-md p-2">
                  {preview.clients_without_nas.map((c) => (
                    <li key={c.login}>
                      <span className="font-medium">{c.name}</span>
                      <span className="text-muted-foreground"> — {c.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.parse_errors.length > 0 && (
              <div className="text-sm">
                <h3 className="font-medium mb-2">
                  Avisos de parsing ({preview.parse_errors.length})
                </h3>
                <ul className="text-xs space-y-1 max-h-48 overflow-y-auto border border-amber-300 dark:border-amber-800 rounded-md p-2 text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/20">
                  {preview.parse_errors.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            {preview.missing_tables && preview.missing_tables.length > 0 && (
              <div className="text-xs text-red-600 dark:text-red-400">
                Tabelas nao encontradas no .maz: {preview.missing_tables.join(', ')}
              </div>
            )}

            <div className="flex items-center gap-2 text-sm">
              <input
                id="forcar"
                type="checkbox"
                checked={forcar}
                onChange={(e) => setForcar(e.target.checked)}
              />
              <label htmlFor="forcar">Forcar importacao (substitui lote MK-Auth anterior, se houver)</label>
            </div>

            <button
              type="button"
              disabled={committing}
              onClick={handleCommit}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-md text-sm font-medium disabled:opacity-50"
            >
              {committing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              Confirmar Importacao
            </button>
          </div>
        )}
      </section>

      {commitResult && (
        <section className="border border-green-300 dark:border-green-800 rounded-xl p-5 bg-green-50 dark:bg-green-950/20 space-y-3">
          <h2 className="font-semibold text-green-800 dark:text-green-300">Importacao concluida</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-sm">
            {Object.entries(commitResult.inserted).map(([k, v]) => (
              <div key={k}>
                <span className="text-muted-foreground">{k}:</span> <strong>{v}</strong>
              </div>
            ))}
          </div>
          <Link
            href={`/provedores/${selectedProvider?.id || ''}`}
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            Abrir provedor no Provix <ExternalLink size={14} />
          </Link>
        </section>
      )}
    </div>
  );
}
