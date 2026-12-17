'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IoCheckmarkOutline,
  IoCopyOutline,
  IoDocumentTextOutline,
  IoPencilOutline,
  IoSendOutline,
  IoSyncOutline,
} from 'react-icons/io5';
import {
  confirmContractSignature,
  downloadSignedDocument,
  getContractSignature,
  rejectContractSignature,
  sendContractSignature,
  signatureBlobError,
  signatureError,
  SIGNATURE_STATUS_LABEL,
  type ContractSignatureState,
} from '@/lib/contract-signature-api';

type Props = {
  contractId: string;
};

export default function ContractSignatureCard({ contractId }: Props) {
  const [state, setState] = useState<ContractSignatureState | null>(null);
  const [loading, setLoading] = useState(true);
  const [sendOpen, setSendOpen] = useState(false);
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [copied, setCopied] = useState(false);
  const [opening, setOpening] = useState<'contrato' | 'comodato' | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    getContractSignature(contractId)
      .then((response) => setState(response.data))
      .catch(() => setState(null))
      .finally(() => setLoading(false));
  }, [contractId]);

  useEffect(() => {
    load();
  }, [load]);

  const send = async () => {
    setBusy(true);
    setNotice('');
    try {
      const response = await sendContractSignature(contractId, channel);
      setState(response.data);
      setNotice(response.data.deliveryMessage || 'Link gerado.');
      setSendOpen(false);
    } catch (error) {
      setNotice(signatureError(error, 'Nao foi possivel enviar o link.'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setNotice('');
    try {
      const response = await confirmContractSignature(contractId);
      setState(response.data);
      setNotice('Assinatura confirmada.');
    } catch (error) {
      setNotice(signatureError(error, 'Nao foi possivel confirmar a assinatura.'));
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    const clean = reason.trim();
    if (clean.length < 3) {
      setNotice('Diga o motivo para o cliente enviar outra foto.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const response = await rejectContractSignature(contractId, clean);
      setState(response.data);
      setRejectOpen(false);
      setReason('');
      setNotice('Foto recusada. Envie o link de novo para o cliente tirar outra.');
    } catch (error) {
      setNotice(signatureError(error, 'Nao foi possivel recusar a foto.'));
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    const link = state?.signature?.link;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setNotice(link);
    }
  };

  const openDocument = async (kind: 'contrato' | 'comodato') => {
    setOpening(kind);
    setNotice('');
    try {
      const response = await downloadSignedDocument(contractId, kind);
      const url = URL.createObjectURL(response.data);
      window.open(url, '_blank', 'noopener');
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      setNotice(await signatureBlobError(error, 'Nao foi possivel abrir o documento assinado.'));
    } finally {
      setOpening(null);
    }
  };

  const status = state?.status ?? 'none';
  const moduleOn = Boolean(state?.signatureModuleEnabled);
  const canSend = moduleOn && (status === 'none' || status === 'pending' || status === 'rejected');
  const showComodato = state?.contractType === 'residencial_comodato'
    && Boolean(state.signature?.includeComodato || state.hasComodatoEquipment);
  const whatsapp = state?.client.whatsapp || '';
  const email = state?.client.email || '';

  if (!loading && state && !moduleOn && !state.signature) return null;

  const badgeClass =
    status === 'signed'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
      : status === 'rejected'
        ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
        : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300';

  const badgeDot =
    status === 'signed'
      ? 'bg-emerald-500'
      : status === 'rejected'
        ? 'bg-rose-500'
        : 'bg-amber-500';

  return (
    <div className="flex h-full flex-col rounded-[20px] border border-black/[0.06] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[14px] font-bold text-gray-900 dark:text-white">
          <IoPencilOutline size={15} className="text-gray-700 dark:text-white/80" />
          <span>Assinatura Eletrônica</span>
        </h3>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${badgeDot}`} />
          {SIGNATURE_STATUS_LABEL[status]}
        </span>
      </div>

      {loading ? (
        <p className="text-xs text-gray-500">Carregando assinatura...</p>
      ) : !state ? (
        <p className="text-xs text-rose-600">Não foi possível carregar a assinatura.</p>
      ) : (
        <div className="space-y-4 text-xs">
          <p className="leading-relaxed text-gray-500 dark:text-white/55">
            O cliente tira duas fotos no link: o rosto e o rosto segurando documento de
            identificação (RG ou CNH). As fotos entram no PDF do contrato, junto com o relatório da
            assinatura. A assinatura só vale depois da conferência.
          </p>

          {moduleOn && state.signature?.link && (
            <div className="rounded-xl border border-black/[0.07] bg-[#F9FAFB] p-3 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-gray-500 dark:text-white/50">
                  Link de assinatura
                </span>
                <button
                  type="button"
                  onClick={copyLink}
                  className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-[#F5F6F8] dark:border-white/10 dark:bg-white/[0.06] dark:text-white/85"
                >
                  {copied ? (
                    <IoCheckmarkOutline size={13} className="text-emerald-600" />
                  ) : (
                    <IoCopyOutline size={13} />
                  )}
                  {copied ? 'Copiado' : 'Copiar URL'}
                </button>
              </div>
              {state.signature.destination && (
                <p className="mt-2 text-[11px] text-gray-500 dark:text-white/50">
                  Último destino: {state.signature.channel === 'email' ? 'e-mail' : 'WhatsApp'}{' '}
                  {state.signature.destination}
                  {state.signature.sentAt ? '' : ' (envio não confirmado)'}
                </p>
              )}
            </div>
          )}

          {state.signature?.rejectionReason && status === 'rejected' && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Motivo da recusa: {state.signature.rejectionReason}
            </p>
          )}

          {(state.signature?.hasPhoto || state.signature?.hasDocumentPhoto) && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openDocument('contrato')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85"
                disabled={opening !== null}
              >
                {opening === 'contrato' ? (
                  <IoSyncOutline size={14} className="animate-spin" />
                ) : (
                  <IoDocumentTextOutline size={14} />
                )}
                {status === 'signed' ? 'Ver documento assinado' : 'Ver contrato com as fotos'}
              </button>
              {showComodato && (
                <button
                  type="button"
                  onClick={() => openDocument('comodato')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85"
                  disabled={opening !== null}
                >
                  {opening === 'comodato' ? (
                    <IoSyncOutline size={14} className="animate-spin" />
                  ) : (
                    <IoDocumentTextOutline size={14} />
                  )}
                  Ver contrato de comodato
                </button>
              )}
            </div>
          )}

          {notice && <p className="text-xs font-medium text-gray-700 dark:text-white/80">{notice}</p>}

          <div className="flex flex-wrap gap-2 pt-1">
            {canSend && (
              <button
                type="button"
                onClick={() => setSendOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111215] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215] dark:hover:bg-gray-200"
                disabled={busy}
              >
                <IoSendOutline size={13} />
                {status === 'none' ? 'Enviar para assinatura' : 'Enviar link de novo'}
              </button>
            )}
            {moduleOn && status === 'submitted' && (
              <>
                <button type="button" onClick={confirm} className="btn-primary" disabled={busy}>
                  {busy ? (
                    <IoSyncOutline size={14} className="animate-spin" />
                  ) : (
                    <IoCheckmarkOutline size={14} />
                  )}
                  Confirmar assinatura
                </button>
                <button type="button" onClick={() => setRejectOpen((open) => !open)} className="btn-neutral" disabled={busy}>
                  Pedir outra foto
                </button>
              </>
            )}
          </div>

          {rejectOpen && (
            <div className="space-y-2">
              <label className="provix-label block" htmlFor="signature-reject-reason">Motivo</label>
              <textarea
                id="signature-reject-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={300}
                rows={3}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-[#111111]"
                placeholder="A foto precisa mostrar o rosto e o documento"
              />
              <button type="button" onClick={reject} className="btn-secondary-orange" disabled={busy}>
                Recusar foto
              </button>
            </div>
          )}
        </div>
      )}

      {sendOpen && state && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-800 dark:bg-[#111111]">
            <h3 className="mb-1 text-lg font-semibold">Enviar para assinatura</h3>
            <p className="mb-4 text-sm text-gray-500">{state.client.name}</p>
            <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
              O link leva o contrato de internet
              {state.contractType === 'residencial_comodato' && state.hasComodatoEquipment ? ' e o termo de comodato' : ''}.
              As duas fotos valem para os dois quando o comodato entra.
            </p>
            <div className="mb-4 space-y-2 text-sm">
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="signature-channel"
                  checked={channel === 'whatsapp'}
                  onChange={() => setChannel('whatsapp')}
                  disabled={!whatsapp}
                />
                <span>
                  WhatsApp
                  <span className="mt-0.5 block text-xs text-gray-500">{whatsapp || 'Cliente sem WhatsApp ou telefone'}</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="signature-channel"
                  checked={channel === 'email'}
                  onChange={() => setChannel('email')}
                  disabled={!email || !state.emailAvailable}
                />
                <span>
                  E-mail
                  <span className="mt-0.5 block text-xs text-gray-500">
                    {!state.emailAvailable
                      ? 'Envio de e-mail nao esta configurado neste servidor'
                      : email || 'Cliente sem e-mail'}
                  </span>
                </span>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSendOpen(false)} className="btn-neutral" disabled={busy}>
                Cancelar
              </button>
              <button
                type="button"
                onClick={send}
                className="btn-primary"
                disabled={busy || (channel === 'whatsapp' ? !whatsapp : !email || !state.emailAvailable)}
              >
                {busy ? (
                  <IoSyncOutline size={14} className="animate-spin" />
                ) : (
                  <IoSendOutline size={14} />
                )}
                Enviar link
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
