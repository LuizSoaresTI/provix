'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import {
  BulkCampaign,
  BulkRecipient,
  cancelBulkCampaign,
  extractApiError,
  getBulkCampaign,
} from '@/lib/messaging';

type Props = {
  open: boolean;
  campaignId: number | null;
  onClose: () => void;
  onUpdated: () => void;
};

function RecipientStatusBadge({ status }: { status: string }) {
  const cls =
    status === 'sent'
      ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
      : status === 'failed'
        ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
        : status === 'skipped'
          ? 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
          : 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300';
  const label =
    status === 'sent'
      ? 'Enviado'
      : status === 'failed'
        ? 'Falhou'
        : status === 'skipped'
          ? 'Ignorado'
          : 'Pendente';
  return (
    <span className={`rounded-full px-2 py-1 text-xs font-medium ${cls}`}>{label}</span>
  );
}

export default function MessagingBulkCampaignDetailModal({
  open,
  campaignId,
  onClose,
  onUpdated,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [campaign, setCampaign] = useState<BulkCampaign | null>(null);
  const [page, setPage] = useState(1);
  const limit = 20;

  const load = useCallback(async () => {
    if (!campaignId) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await getBulkCampaign(campaignId, { page, limit });
      setCampaign(data);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao carregar campanha'));
    } finally {
      setLoading(false);
    }
  }, [campaignId, page]);

  useEffect(() => {
    if (!open || !campaignId) return;
    load();
  }, [open, campaignId, load]);

  useEffect(() => {
    if (open) setPage(1);
  }, [open, campaignId]);

  if (!open || !campaignId) return null;

  const recipients: BulkRecipient[] = campaign?.recipients?.items || [];
  const total = campaign?.recipients?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const canCancel =
    campaign?.status === 'queued' || campaign?.status === 'processing';

  const handleCancel = async () => {
    if (
      !confirm(
        'Cancelar esta campanha? Destinatarios ainda nao enviados nao receberao a mensagem.',
      )
    ) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data } = await cancelBulkCampaign(campaignId);
      setCampaign(data);
      onUpdated();
    } catch (err) {
      setError(extractApiError(err, 'Erro ao cancelar campanha'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl dark:bg-[#111111]">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Detalhes da Campanha</h2>
            {campaign && (
              <p className="text-xs text-gray-500">
                #{campaign.id} — {campaign.description} — status: {campaign.status}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Fechar
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="mb-4 flex flex-wrap gap-2">
          {(campaign?.status === 'queued' || campaign?.status === 'processing') && (
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={handleCancel}
              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              Cancelar campanha
            </button>
          )}
        </div>

        {campaign && (
          <div className="mb-4 grid gap-2 rounded-lg border border-gray-200 p-3 text-xs dark:border-gray-700 sm:grid-cols-4">
            <div>
              <span className="text-gray-500">Total</span>
              <p className="font-medium">{campaign.total_recipients}</p>
            </div>
            <div>
              <span className="text-gray-500">Enviados</span>
              <p className="font-medium">{campaign.sent_count}</p>
            </div>
            <div>
              <span className="text-gray-500">Falhas</span>
              <p className="font-medium">{campaign.failed_count}</p>
            </div>
            <div>
              <span className="text-gray-500">Ignorados</span>
              <p className="font-medium">{campaign.skipped_count}</p>
            </div>
          </div>
        )}

        {loading && !campaign ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
          </div>
        ) : (
          <>
            <div className="provix-table-wrap">
              <table className="provix-table">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Telefone</th>
                    <th>Status</th>
                    <th>Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {recipients.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-sm text-gray-500">
                        Nenhum destinatario
                      </td>
                    </tr>
                  ) : (
                    recipients.map((r) => (
                      <tr key={r.id}>
                        <td>{r.client_name}</td>
                        <td className="font-mono text-sm">{r.destination || '—'}</td>
                        <td>
                          <RecipientStatusBadge status={r.status} />
                        </td>
                        <td className="text-xs text-gray-500">{r.skip_reason || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between">
                <span className="text-sm provix-label">{total} destinatario(s)</span>
                <div className="flex gap-1">
                  {Array.from({ length: totalPages }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setPage(i + 1)}
                      className={`rounded px-2.5 py-1 text-xs ${
                        page === i + 1
                          ? 'bg-[#DC2626] text-white'
                          : 'border border-gray-200 dark:border-gray-700'
                      }`}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
