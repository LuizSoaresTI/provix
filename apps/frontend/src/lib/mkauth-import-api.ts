import api from './api';

export type MkauthUploadResponse = {
  importId: string;
  sqlRoot: string;
  sqlFilesCount: number;
  sqlFiles: string[];
};

export type MkauthPreviewCounts = {
  nas_source: number;
  pops_mapped: number;
  nas_mapped: number;
  plans_total: number;
  plans_for_review: number;
  plans_importable: number;
  clients_mapped: number;
  contracts_mapped: number;
  invoices_mapped: number;
  invoices_skipped: number;
  invoices_without_gateway?: number;
  sis_boleto_rows?: number;
};

export type MkauthPlanReview = {
  name: string;
  reason: string;
};

export type MkauthClientWithoutNas = {
  login: string;
  name: string;
  reason: string;
};

export type MkauthProviderGateway = {
  resolved: string | null;
  source: string;
  dominant_account_id: string | null;
  accounts_ranked: Array<{ id: string; count: number }>;
  gateway_votes: Record<string, number> | null;
};

export type MkauthSisBoletoSummary = {
  id: number | string;
  utilizar: string | null;
  banco: string | null;
  gateway_mk: string | null;
  nome: string | null;
  delconta: string | null;
  provix_gateway: string | null;
};

export type MkauthPreviewResponse = {
  generated_at: string;
  slug: string;
  import_id: string | null;
  provider: {
    id: string;
    slug: string;
    company_name: string;
    status: string;
  } | null;
  existing_counts: Record<string, number> | null;
  counts: MkauthPreviewCounts;
  plans_for_review: MkauthPlanReview[];
  clients_without_nas: MkauthClientWithoutNas[];
  clients_without_plan_count: number;
  invoices_by_status: Record<string, number>;
  invoices_by_gateway?: Record<string, number>;
  provider_gateway?: MkauthProviderGateway | null;
  sis_boleto_summary?: MkauthSisBoletoSummary[];
  parse_errors: string[];
  missing_tables?: string[];
  sql_files_found?: Record<string, string>;
};

export type MkauthCommitResponse = {
  slug: string;
  before_counts: Record<string, number>;
  inserted: Record<string, number>;
  skipped: Record<string, number>;
  after_counts: Record<string, number>;
};

export function uploadMkauthMaz(file: File, onProgress?: (pct: number) => void) {
  const form = new FormData();
  form.append('file', file);
  return api.post<MkauthUploadResponse>('/super-admin/mkauth-import/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (evt) => {
      if (!onProgress || !evt.total) return;
      onProgress(Math.round((evt.loaded / evt.total) * 100));
    },
  });
}

export function previewMkauthImport(importId: string, slug: string) {
  return api.post<MkauthPreviewResponse>(
    `/super-admin/mkauth-import/${importId}/preview`,
    {},
    { params: { slug } },
  );
}

export function commitMkauthImport(
  importId: string,
  body: { slug: string; aprovarPlanos?: string[]; forcar?: boolean },
) {
  return api.post<MkauthCommitResponse>(`/super-admin/mkauth-import/${importId}/commit`, body);
}
