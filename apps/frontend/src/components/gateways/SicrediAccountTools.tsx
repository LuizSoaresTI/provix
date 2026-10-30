'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  extractApiError,
  getSicrediMonitor,
  getSicrediWebhookStatus,
  registerSicrediWebhook,
  SicrediMonitor,
  SicrediWebhookStatus,
  testSicrediConnection,
  urlAtualConflito409,
} from '@/lib/gateway-accounts';

type Aba = 'conexao' | 'webhook' | 'monitor';

type Props = {
  open: boolean;
  accountId: number | null;
  apelido: string | null;
  sandbox: boolean;
  initialTab: Aba;
  onClose: () => void;
};

function formatarData(valor: string | null | undefined): string {
  if (!valor) return '—';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return String(valor);
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(data);
}

export default function SicrediAccountTools({
  open,
  accountId,
  apelido,
  sandbox,
  initialTab,
  onClose,
}: Props) {
  const [aba, setAba] = useState<Aba>(initialTab);
  const [conexao, setConexao] = useState('');
  const [conexaoOk, setConexaoOk] = useState<boolean | null>(null);
  const [testando, setTestando] = useState(false);
  const [webhook, setWebhook] = useState<SicrediWebhookStatus | null>(null);
  const [webhookMsg, setWebhookMsg] = useState('');
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [urlConflito, setUrlConflito] = useState<string | null>(null);
  const [monitor, setMonitor] = useState<SicrediMonitor | null>(null);
  const [monitorErro, setMonitorErro] = useState('');
  const [monitorLoading, setMonitorLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAba(initialTab);
    setConexao('');
    setConexaoOk(null);
    setWebhook(null);
    setWebhookMsg('');
    setUrlConflito(null);
    setMonitor(null);
    setMonitorErro('');
  }, [open, initialTab, accountId]);

  useEffect(() => {
    if (!open || !accountId || aba !== 'monitor') return;
    setMonitorLoading(true);
    setMonitorErro('');
    getSicrediMonitor(accountId)
      .then(({ data }) => setMonitor(data))
      .catch((err) => setMonitorErro(extractApiError(err, 'Erro ao carregar monitoramento')))
      .finally(() => setMonitorLoading(false));
  }, [open, accountId, aba]);

  useEffect(() => {
    if (!open || !accountId || aba !== 'webhook' || sandbox) return;
    setWebhookBusy(true);
    setWebhookMsg('');
    getSicrediWebhookStatus(accountId)
      .then(({ data }) => setWebhook(data))
      .catch((err) => setWebhookMsg(extractApiError(err, 'Erro ao consultar webhook')))
      .finally(() => setWebhookBusy(false));
  }, [open, accountId, aba, sandbox]);

  if (!open || !accountId) return null;

  const testar = async () => {
    setTestando(true);
    setConexao('');
    setConexaoOk(null);
    try {
      const { data } = await testSicrediConnection(accountId);
      setConexaoOk(data.ok);
      setConexao(data.mensagem);
    } catch (err) {
      setConexaoOk(false);
      setConexao(extractApiError(err, 'Falha ao testar conexao'));
    } finally {
      setTestando(false);
    }
  };

  const registrar = async (substituir: boolean) => {
    setWebhookBusy(true);
    setWebhookMsg('');
    try {
      await registerSicrediWebhook(accountId, substituir);
      setUrlConflito(null);
      setWebhookMsg(substituir ? 'Webhook substituido.' : 'Webhook registrado.');
      const { data } = await getSicrediWebhookStatus(accountId);
      setWebhook(data);
    } catch (err) {
      const url = urlAtualConflito409(err);
      if (url !== null) {
        setUrlConflito(url);
      } else {
        setWebhookMsg(extractApiError(err, 'Erro ao registrar webhook'));
      }
    } finally {
      setWebhookBusy(false);
    }
  };

  const abas: { id: Aba; label: string }[] = [
    { id: 'conexao', label: 'Testar conexao' },
    { id: 'webhook', label: 'Webhook' },
    { id: 'monitor', label: 'Monitoramento' },
  ];

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 shadow-xl dark:border-gray-800 dark:bg-[#111111]">
        <h3 className="text-lg font-semibold">Sicredi — {apelido || `Conta #${accountId}`}</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {abas.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setAba(item.id)}
              className={`rounded-lg border px-3 py-1.5 text-sm ${
                aba === item.id
                  ? 'border-[#DC2626] bg-[#DC2626] text-white'
                  : 'border-gray-200 dark:border-gray-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {aba === 'conexao' && (
          <div className="mt-4 space-y-3">
            <button
              type="button"
              onClick={testar}
              disabled={testando}
              className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {testando ? 'Testando...' : 'Testar conexao'}
            </button>
            {conexao && (
              <p className={`text-sm ${conexaoOk ? 'text-green-600' : 'text-red-600'}`}>{conexao}</p>
            )}
          </div>
        )}

        {aba === 'webhook' && (
          <div className="mt-4 space-y-3">
            {sandbox ? (
              <p className="text-sm text-gray-500">Webhook do Sicredi so existe em producao</p>
            ) : webhookBusy && !webhook ? (
              <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
            ) : (
              <div className="space-y-1 text-sm">
                <p>Status: {webhook?.contratado ? 'Contratado' : 'Nao contratado'}</p>
                {webhook?.url_mascarada && <p className="break-all text-xs text-gray-500">{webhook.url_mascarada}</p>}
                {webhook?.contrato_status && <p className="text-xs text-gray-500">Contrato: {webhook.contrato_status}</p>}
              </div>
            )}
            <button
              type="button"
              disabled={sandbox || webhookBusy}
              title={sandbox ? 'Webhook do Sicredi so existe em producao' : undefined}
              onClick={() => registrar(false)}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700"
            >
              Registrar webhook
            </button>
            {webhookMsg && <p className="text-sm text-gray-600 dark:text-gray-300">{webhookMsg}</p>}
          </div>
        )}

        {aba === 'monitor' && (
          <div className="mt-4 space-y-4">
            {monitorLoading ? (
              <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
            ) : monitorErro ? (
              <p className="text-sm text-red-600">{monitorErro}</p>
            ) : monitor ? (
              <>
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <p>Webhooks recebidos (7 dias): {monitor.webhooks.recebidos_7d}</p>
                  <p>Processados (7 dias): {monitor.webhooks.processados_7d}</p>
                  <p>Pendentes: {monitor.webhooks.pendentes}</p>
                  <p>Com erro: {monitor.webhooks.com_erro}</p>
                  <p>Ultimo recebido: {formatarData(monitor.webhooks.ultimo_recebido_em)}</p>
                  <p>Ultima baixa: {formatarData(monitor.conciliacao.ultima_baixa_em)}</p>
                </div>
                {monitor.alertas.length === 0 ? (
                  <p className="text-sm text-gray-500">Nenhum alerta</p>
                ) : (
                  <div className="provix-table-wrap">
                    <table className="provix-table">
                      <thead>
                        <tr>
                          <th>Data</th>
                          <th>Fatura</th>
                          <th>Cliente</th>
                          <th>Mensagem</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monitor.alertas.map((alerta) => (
                          <tr key={`${alerta.invoice_id}-${alerta.data}`}>
                            <td className="whitespace-nowrap text-xs">{formatarData(alerta.data)}</td>
                            <td>{alerta.invoice_id}</td>
                            <td>{alerta.cliente_nome || '—'}</td>
                            <td className="text-xs">{alerta.mensagem}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
          >
            Fechar
          </button>
        </div>
      </div>

      {urlConflito !== null && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <h4 className="text-base font-semibold">Substituir webhook</h4>
            {urlConflito && <p className="mt-3 break-all text-xs text-gray-500">{urlConflito}</p>}
            <p className="mt-3 text-sm">
              Ja existe um webhook deste beneficiario apontando para outro sistema. Substituir fara o outro sistema deixar de receber as baixas.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUrlConflito(null)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={webhookBusy}
                onClick={() => registrar(true)}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                Substituir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
