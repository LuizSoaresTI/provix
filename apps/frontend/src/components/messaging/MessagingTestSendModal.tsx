'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { extractApiError, MessagingConfig, testSendMessagingConfig } from '@/lib/messaging';

type Props = {
  open: boolean;
  config: MessagingConfig | null;
  onClose: () => void;
};

const inp =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900';

export default function MessagingTestSendModal({ open, config, onClose }: Props) {
  const [to, setTo] = useState('');
  const [contractId, setContractId] = useState('');
  const [message, setMessage] = useState('Teste de envio Provix');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  const isRdNexus = config?.driver === 'rd_nexus';

  useEffect(() => {
    if (!open || !config) return;
    setError('');
    setResult('');
    setTo('');
    setContractId('');
    setMessage(
      config.driver === 'rd_nexus'
        ? '#alerta_de_cobranca|Joao|12345|R$ 89,90|05/12/2026|https://link-da-cobranca'
        : 'Teste de envio Provix',
    );
  }, [open, config]);

  if (!open || !config) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResult('');

    if (!to.trim()) {
      setError('Informe o numero de destino');
      return;
    }

    const parsedContract = contractId.trim() ? Number(contractId.trim()) : undefined;
    if (isRdNexus && contractId.trim() && (!parsedContract || parsedContract < 1)) {
      setError('Numero do contrato invalido');
      return;
    }

    setBusy(true);
    try {
      const { data } = await testSendMessagingConfig(config.id, {
        to: to.trim(),
        message: message.trim(),
        contract_id: parsedContract,
      });
      setResult(
        data.success
          ? `Enviado com sucesso (log #${data.logId}). Status: ${data.status}`
          : `Falha no envio (log #${data.logId}): ${data.providerResponse}`,
      );
    } catch (err) {
      setError(extractApiError(err, 'Erro ao testar envio'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
        <h2 className="text-lg font-semibold">Testar envio</h2>
        <p className="mt-1 text-sm text-gray-500">
          {config.apelido || `Conta #${config.id}`}
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium">Destino (telefone)</label>
            <input
              type="text"
              className={inp}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder={isRdNexus ? '5584999999999' : '31999998888'}
              maxLength={20}
            />
          </div>
          {isRdNexus && (
            <div>
              <label className="mb-1 block text-sm font-medium">Numero do contrato</label>
              <input
                type="number"
                min={1}
                className={inp}
                value={contractId}
                onChange={(e) => setContractId(e.target.value)}
                placeholder="12345"
              />
              <p className="mt-1 text-xs text-gray-500">
                Vai no parametro cliente. A mensagem precisa ir no formato do modelo, ja preenchida.
              </p>
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium">Mensagem</label>
            <textarea
              className={`${inp} min-h-[80px]`}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={1000}
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}
          {result && (
            <p
              className={`text-sm ${result.startsWith('Enviado') ? 'text-green-600 dark:text-green-400' : 'text-amber-600'}`}
            >
              {result}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
            >
              Fechar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {busy && <Loader2 size={14} className="animate-spin" />}
              Enviar teste
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
