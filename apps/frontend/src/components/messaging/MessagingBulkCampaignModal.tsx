'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getPops } from '@/lib/network-api';
import {
  BulkCampaignPreview,
  CONTRACT_STATUS_OPTIONS,
  createBulkCampaign,
  extractApiError,
  joinCsv,
  listMessagingConfigs,
  MessagingConfig,
  previewBulkCampaign,
} from '@/lib/messaging';

type PopOption = { id: number; name: string };

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
};

const inp =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900';

export default function MessagingBulkCampaignModal({ open, onClose, onSaved }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [error, setError] = useState('');

  const [configs, setConfigs] = useState<MessagingConfig[]>([]);
  const [pops, setPops] = useState<PopOption[]>([]);

  const [contractStatuses, setContractStatuses] = useState<string[]>(['active']);
  const [popIds, setPopIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<BulkCampaignPreview | null>(null);
  const [previewDone, setPreviewDone] = useState(false);

  const [messagingConfigId, setMessagingConfigId] = useState('');
  const [description, setDescription] = useState('');
  const [messageTemplate, setMessageTemplate] = useState(
    'Ola {{cliente}}, mensagem da sua operadora.',
  );

  useEffect(() => {
    if (!open) return;
    setError('');
    setStep(1);
    setPreview(null);
    setPreviewDone(false);
    setContractStatuses(['active']);
    setPopIds([]);
    setMessagingConfigId('');
    setDescription('');
    setMessageTemplate('Ola {{cliente}}, mensagem da sua operadora.');

    Promise.all([
      listMessagingConfigs().then((r) => setConfigs(Array.isArray(r.data) ? r.data : [])),
      getPops().then((r) => setPops(Array.isArray(r.data) ? r.data : [])),
    ]).catch(() => {});
  }, [open]);

  if (!open) return null;

  const toggleMulti = (current: string[], value: string): string[] =>
    current.includes(value) ? current.filter((v) => v !== value) : [...current, value];

  const handlePreview = async () => {
    setError('');
    if (!contractStatuses.length) {
      setError('Selecione ao menos um status de contrato');
      return;
    }
    setPreviewBusy(true);
    try {
      const statuses = joinCsv(contractStatuses);
      if (!statuses) {
        setError('Selecione ao menos um status de contrato');
        return;
      }
      const { data } = await previewBulkCampaign({
        contract_statuses: statuses,
        pop_ids: joinCsv(popIds) || undefined,
      });
      setPreview(data);
      setPreviewDone(true);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao gerar preview'));
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!previewDone || !preview) {
      setError('Execute o preview antes de criar a campanha');
      return;
    }
    if (!messagingConfigId) {
      setError('Selecione uma conta de mensageria');
      return;
    }
    if (!description.trim()) {
      setError('Descricao e obrigatoria');
      return;
    }
    if (!messageTemplate.trim()) {
      setError('Template da mensagem e obrigatorio');
      return;
    }

    const withPhone = preview.withPhone;
    if (
      !confirm(
        `Isso vai enviar para ${withPhone} destinatarios. Confirma?\n\nTotal elegivel: ${preview.total} (com telefone: ${withPhone}, sem telefone: ${preview.withoutPhone}).`,
      )
    ) {
      return;
    }

    setBusy(true);
    try {
      const statuses = joinCsv(contractStatuses);
      if (!statuses) {
        setError('Selecione ao menos um status de contrato');
        return;
      }
      await createBulkCampaign({
        messaging_config_id: Number(messagingConfigId),
        description: description.trim(),
        message_template: messageTemplate,
        contract_statuses: statuses,
        pop_ids: joinCsv(popIds) || undefined,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(extractApiError(err, 'Erro ao criar campanha'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl dark:bg-[#111111]">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Nova Campanha — Envio em Lote</h2>
            <p className="text-xs text-gray-500">
              Etapa {step} de 2 — {step === 1 ? 'Filtro e Preview' : 'Mensagem e Confirmacao'}
            </p>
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

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">Status de contrato</p>
              <div className="flex flex-wrap gap-2">
                {CONTRACT_STATUS_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2 py-1 text-xs dark:border-gray-700"
                  >
                    <input
                      type="checkbox"
                      checked={contractStatuses.includes(opt.value)}
                      onChange={() =>
                        setContractStatuses(toggleMulti(contractStatuses, opt.value))
                      }
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">POPs (opcional)</p>
              <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
                {pops.length === 0 ? (
                  <span className="text-xs text-gray-500">Nenhum POP cadastrado</span>
                ) : (
                  pops.map((pop) => (
                    <label
                      key={pop.id}
                      className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2 py-1 text-xs dark:border-gray-700"
                    >
                      <input
                        type="checkbox"
                        checked={popIds.includes(String(pop.id))}
                        onChange={() => setPopIds(toggleMulti(popIds, String(pop.id)))}
                      />
                      {pop.name}
                    </label>
                  ))
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={previewBusy}
              onClick={handlePreview}
              className="inline-flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {previewBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Ver quem vai receber
            </button>

            {preview && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-700 dark:bg-gray-900/40">
                <p>
                  <strong>Total:</strong> {preview.total}
                </p>
                <p>
                  <strong>Com telefone:</strong> {preview.withPhone}
                </p>
                <p>
                  <strong>Sem telefone:</strong> {preview.withoutPhone}
                </p>
                {preview.sample.length > 0 && (
                  <div className="mt-3">
                    <p className="mb-1 font-medium">Amostra (ate 10)</p>
                    <ul className="space-y-1 text-xs">
                      {preview.sample.map((row) => (
                        <li key={`${row.contract_id}-${row.phone}`}>
                          {row.client_name} — {row.phone || 'sem telefone'} (contrato{' '}
                          {row.contract_id})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!previewDone}
                onClick={() => {
                  setError('');
                  setStep(2);
                }}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                title={
                  !previewDone
                    ? 'Execute o preview antes de avancar'
                    : 'Avancar para mensagem'
                }
              >
                Proximo
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium">Conta de Mensageria</label>
              <select
                className={inp}
                value={messagingConfigId}
                onChange={(e) => setMessagingConfigId(e.target.value)}
                required
              >
                <option value="">Selecione...</option>
                {configs.map((cfg) => (
                  <option key={cfg.id} value={cfg.id}>
                    {cfg.apelido || `Conta #${cfg.id}`} ({cfg.channel})
                    {!cfg.active ? ' (inativa)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Descricao</label>
              <input
                type="text"
                className={inp}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={150}
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Template da mensagem</label>
              <textarea
                className={`${inp} min-h-[100px]`}
                value={messageTemplate}
                onChange={(e) => setMessageTemplate(e.target.value)}
                required
              />
              <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                Em envio em lote, a unica variavel disponivel e {'{{cliente}}'}. As variaveis{' '}
                {'{{valor}}'}, {'{{vencimento}}'}, {'{{link}}'}, {'{{pdf}}'} e{' '}
                {'{{contrato_id}}'} das regras de aviso NAO funcionam aqui (nao ha fatura
                associada).
              </p>
            </div>

            {preview && (
              <div className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-200">
                Isso vai enviar para <strong>{preview.withPhone}</strong> destinatarios.
                Confirma? (Total elegivel: {preview.total}; sem telefone:{' '}
                {preview.withoutPhone} serao marcados como skipped.)
              </div>
            )}

            <div className="flex justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Voltar
              </button>
              <button
                type="submit"
                disabled={busy || !previewDone}
                className="inline-flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Criar e Iniciar Envio
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
