'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, FileText, Loader2, Send } from 'lucide-react';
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

  return (
    <div className="provix-card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="provix-card-title mb-0">Assinatura eletronica</h3>
        <span className="rounded-full border border-gray-200 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:border-gray-700 dark:text-gray-300">
          {SIGNATURE_STATUS_LABEL[status]}
        </span>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Carregando assinatura...</p>
      ) : !state ? (
        <p className="text-sm text-red-600">Nao foi possivel carregar a assinatura.</p>
      ) : (
        <div className="space-y-3 text-sm">
          <p className="text-gray-600 dark:text-gray-400">
            O cliente tira duas fotos no link: o rosto e o rosto segurando a identidade ou a habilitacao.
            As fotos entram no PDF do contrato, junto com o relatorio da assinatura.
            A assinatura so vale depois da conferencia.
          </p>

          {moduleOn && state.signature?.link && (
            <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="provix-label">Link</span>
                <button type="button" onClick={copyLink} className="btn-neutral text-xs">
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copiado' : 'Copiar URL'}
                </button>
              </div>
              {state.signature.destination && (
                <p className="mt-2 text-xs text-gray-500">
                  Ultimo destino: {state.signature.channel === 'email' ? 'e-mail' : 'WhatsApp'} {state.signature.destination}
                  {state.signature.sentAt ? '' : ' (envio nao confirmado)'}
                </p>
              )}
            </div>
          )}

          {state.signature?.rejectionReason && status === 'rejected' && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Motivo da recusa: {state.signature.rejectionReason}
            </p>
          )}

          {(state.signature?.hasPhoto || state.signature?.hasDocumentPhoto) && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => openDocument('contrato')} className="btn-neutral" disabled={opening !== null}>
                {opening === 'contrato' ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
                {status === 'signed' ? 'Ver documento assinado' : 'Ver contrato com as fotos'}
              </button>
              {showComodato && (
                <button type="button" onClick={() => openDocument('comodato')} className="btn-neutral" disabled={opening !== null}>
                  {opening === 'comodato' ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
                  Ver contrato de comodato
                </button>
              )}
            </div>
          )}

          {notice && <p className="text-sm text-gray-700 dark:text-gray-200">{notice}</p>}

          <div className="flex flex-wrap gap-2">
            {canSend && (
              <button type="button" onClick={() => setSendOpen(true)} className="btn-primary" disabled={busy}>
                <Send size={14} />
                {status === 'none' ? 'Enviar para assinatura' : 'Enviar link de novo'}
              </button>
            )}
            {moduleOn && status === 'submitted' && (
              <>
                <button type="button" onClick={confirm} className="btn-primary" disabled={busy}>
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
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
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                Enviar link
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
