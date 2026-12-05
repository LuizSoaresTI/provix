'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  createMessagingConfig,
  extractApiError,
  getDriversForChannel,
  getMessagingConfig,
  MESSAGING_CHANNEL_LABELS,
  MESSAGING_CHANNELS,
  MESSAGING_DRIVER_LABELS,
  MessagingChannel,
  MessagingConfigDetail,
  MessagingDriver,
  updateMessagingConfig,
} from '@/lib/messaging';

type Props = {
  open: boolean;
  mode: 'create' | 'edit';
  configId?: number;
  onClose: () => void;
  onSaved: () => void;
};

const inp =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900';

const DEFAULT_HTTP_CONFIG = {
  url: '',
  method: 'POST' as const,
  set_to: 'to',
  set_msg: 'msg',
  set_contrato: 'contrato_id',
  set_link: 'link',
  set_pdf: 'pdf',
  set_invoice_id: 'invoice_id',
};

function defaultNormalizeForChannel(channel: MessagingChannel): boolean {
  return channel === 'sms';
}

export default function MessagingConfigModal({
  open,
  mode,
  configId,
  onClose,
  onSaved,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [apelido, setApelido] = useState('');
  const [channel, setChannel] = useState<MessagingChannel>('sms');
  const [driver, setDriver] = useState<MessagingDriver>('http_generic');
  const [url, setUrl] = useState('');
  const [method, setMethod] = useState<'GET' | 'POST' | 'PUT'>('POST');
  const [setTo, setSetTo] = useState('to');
  const [setMsg, setSetMsg] = useState('msg');
  const [setContrato, setSetContrato] = useState('contrato_id');
  const [setLink, setSetLink] = useState('link');
  const [setPdf, setSetPdf] = useState('pdf');
  const [setInvoiceId, setSetInvoiceId] = useState('invoice_id');
  const [intervalSeconds, setIntervalSeconds] = useState('5');
  const [active, setActive] = useState(true);
  const [purposeBilling, setPurposeBilling] = useState(true);
  const [purposeOccurrence, setPurposeOccurrence] = useState(false);
  const [purposePasswordRecovery, setPurposePasswordRecovery] = useState(false);
  const [normalizeMessage, setNormalizeMessage] = useState(true);

  const availableDrivers = useMemo(() => getDriversForChannel(channel), [channel]);

  useEffect(() => {
    if (!availableDrivers.includes(driver)) {
      setDriver(availableDrivers[0] ?? 'http_generic');
    }
  }, [availableDrivers, driver]);

  useEffect(() => {
    if (!open) return;
    setError('');

    if (mode === 'create') {
      setApelido('');
      setChannel('sms');
      setDriver('http_generic');
      setUrl('');
      setMethod('POST');
      setSetTo('to');
      setSetMsg('msg');
      setSetContrato('contrato_id');
      setSetLink('link');
      setSetPdf('pdf');
      setSetInvoiceId('invoice_id');
      setIntervalSeconds('5');
      setActive(true);
      setPurposeBilling(true);
      setPurposeOccurrence(false);
      setPurposePasswordRecovery(false);
      setNormalizeMessage(true);
      return;
    }

    if (!configId) return;
    setLoading(true);
    getMessagingConfig(configId)
      .then(({ data }) => {
        applyDetail(data);
      })
      .catch((err) => setError(extractApiError(err, 'Erro ao carregar conta')))
      .finally(() => setLoading(false));
  }, [open, mode, configId]);

  const applyDetail = (data: MessagingConfigDetail) => {
    setApelido(data.apelido || '');
    setChannel(data.channel || 'sms');
    setDriver((data.driver as MessagingDriver) || 'http_generic');
    setUrl(data.config?.url || '');
    setMethod(data.config?.method || 'POST');
    setSetTo(data.config?.set_to || 'to');
    setSetMsg(data.config?.set_msg || 'msg');
    setSetContrato(data.config?.set_contrato || 'contrato_id');
    setSetLink(data.config?.set_link || 'link');
    setSetPdf(data.config?.set_pdf || 'pdf');
    setSetInvoiceId(data.config?.set_invoice_id || 'invoice_id');
    setIntervalSeconds(String(data.interval_seconds ?? 5));
    setActive(!!data.active);
    setPurposeBilling(!!data.purpose_billing);
    setPurposeOccurrence(!!data.purpose_occurrence);
    setPurposePasswordRecovery(!!data.purpose_password_recovery);
    setNormalizeMessage(!!data.normalize_message);
  };

  const handleChannelChange = (nextChannel: MessagingChannel) => {
    setChannel(nextChannel);
    if (mode === 'create') {
      setNormalizeMessage(defaultNormalizeForChannel(nextChannel));
    }
  };

  const handleDriverChange = (nextDriver: MessagingDriver) => {
    setDriver(nextDriver);
    if (nextDriver === 'rd_nexus') {
      setNormalizeMessage(false);
    }
  };

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setError('URL do webhook e obrigatoria');
      return;
    }

    const interval = parseInt(intervalSeconds, 10);
    if (Number.isNaN(interval) || interval < 0 || interval > 3600) {
      setError('Intervalo deve ser entre 0 e 3600 segundos');
      return;
    }

    const config =
      driver === 'rd_nexus'
        ? { url: trimmedUrl }
        : {
            url: trimmedUrl,
            method,
            set_to: setTo.trim() || 'to',
            set_msg: setMsg.trim() || 'msg',
            set_contrato: setContrato.trim() || undefined,
            set_link: setLink.trim() || undefined,
            set_pdf: setPdf.trim() || undefined,
            set_invoice_id: setInvoiceId.trim() || undefined,
          };

    const payload = {
      apelido: apelido.trim() || undefined,
      config,
      interval_seconds: interval,
      active,
      purpose_billing: purposeBilling,
      purpose_occurrence: purposeOccurrence,
      purpose_password_recovery: purposePasswordRecovery,
      normalize_message: driver === 'rd_nexus' ? false : normalizeMessage,
    };

    setBusy(true);
    try {
      if (mode === 'create') {
        await createMessagingConfig({ channel, driver, ...payload });
      } else if (configId) {
        await updateMessagingConfig(configId, payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(extractApiError(err, 'Erro ao salvar conta'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
        <h2 className="text-lg font-semibold">
          {mode === 'create' ? 'Nova conta' : 'Editar conta'}
        </h2>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium">Apelido</label>
              <input
                type="text"
                className={inp}
                value={apelido}
                onChange={(e) => setApelido(e.target.value)}
                placeholder="Ex: WhatsApp via n8n"
                maxLength={100}
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Canal</label>
              <select
                className={inp}
                value={channel}
                onChange={(e) => handleChannelChange(e.target.value as MessagingChannel)}
                disabled={mode === 'edit'}
              >
                {MESSAGING_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {MESSAGING_CHANNEL_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Driver</label>
              <select
                className={inp}
                value={driver}
                onChange={(e) => handleDriverChange(e.target.value as MessagingDriver)}
                disabled={mode === 'edit'}
              >
                {availableDrivers.map((d) => (
                  <option key={d} value={d}>
                    {MESSAGING_DRIVER_LABELS[d] || d}
                  </option>
                ))}
              </select>
            </div>

            {(driver === 'http_generic' || driver === 'rd_nexus') && (
              <div className="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                <p className="text-xs text-gray-500">
                  {driver === 'rd_nexus'
                    ? 'URL do chat deste provedor. O envio e um GET com numero (telefone), mensagem (modelo preenchido) e cliente (numero do contrato). O link do boleto vai dentro da mensagem.'
                    : 'URL para onde a mensagem sera enviada via POST/GET. Compativel com automacoes como n8n, Make, Zapier ou qualquer webhook que aceite os campos abaixo.'}
                </p>
                <div>
                  <label className="mb-1 block text-sm font-medium">
                    {driver === 'rd_nexus' ? 'URL do chat' : 'URL do webhook'}
                  </label>
                  <input
                    type="url"
                    className={inp}
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder={
                      driver === 'rd_nexus'
                        ? 'https://chat.eryx.com.br/eryx/g/...'
                        : 'https://exemplo.com/webhook'
                    }
                    required
                  />
                </div>
                {driver === 'rd_nexus' && (
                  <p className="text-xs text-gray-500">
                    Exemplo no dia do vencimento:{' '}
                    #fatura_vencimento|{'{cliente}'}|{'{idcontrato}'}. Outros modelos
                    (cobranca com valor/link) tambem podem ser usados na regra.
                  </p>
                )}
                {driver === 'http_generic' && (
                <>
                <div>
                  <label className="mb-1 block text-sm font-medium">Metodo HTTP</label>
                  <select
                    className={inp}
                    value={method}
                    onChange={(e) => setMethod(e.target.value as 'GET' | 'POST' | 'PUT')}
                  >
                    <option value="POST">POST</option>
                    <option value="GET">GET</option>
                    <option value="PUT">PUT</option>
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Campo destino (set_to)</label>
                    <input
                      type="text"
                      className={inp}
                      value={setTo}
                      onChange={(e) => setSetTo(e.target.value)}
                      placeholder="to"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Campo mensagem (set_msg)</label>
                    <input
                      type="text"
                      className={inp}
                      value={setMsg}
                      onChange={(e) => setSetMsg(e.target.value)}
                      placeholder="msg"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Campo contrato (set_contrato)</label>
                    <input
                      type="text"
                      className={inp}
                      value={setContrato}
                      onChange={(e) => setSetContrato(e.target.value)}
                      placeholder="contrato_id"
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Campo link (set_link)</label>
                    <input
                      type="text"
                      className={inp}
                      value={setLink}
                      onChange={(e) => setSetLink(e.target.value)}
                      placeholder="link"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Campo PDF (set_pdf)</label>
                    <input
                      type="text"
                      className={inp}
                      value={setPdf}
                      onChange={(e) => setSetPdf(e.target.value)}
                      placeholder="pdf"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Campo fatura (set_invoice_id)</label>
                    <input
                      type="text"
                      className={inp}
                      value={setInvoiceId}
                      onChange={(e) => setSetInvoiceId(e.target.value)}
                      placeholder="invoice_id"
                    />
                  </div>
                </div>
                <p className="text-xs text-gray-500">
                  Nomes dos campos enviados ao endpoint de destino. Link e PDF do boleto sao
                  preenchidos automaticamente nos avisos de cobranca.
                </p>
                </>
                )}
              </div>
            )}

            <div>
              <label className="mb-1 block text-sm font-medium">
                Intervalo entre envios (segundos)
              </label>
              <input
                type="number"
                min={0}
                max={3600}
                className={inp}
                value={intervalSeconds}
                onChange={(e) => setIntervalSeconds(e.target.value)}
              />
              <p className="mt-1 text-xs text-gray-500">
                Usado no aviso automatico para respeitar rate limit do provedor.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Finalidades</p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={purposeBilling}
                  onChange={(e) => setPurposeBilling(e.target.checked)}
                />
                Cobranca
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={purposeOccurrence}
                  onChange={(e) => setPurposeOccurrence(e.target.checked)}
                />
                Ocorrencia
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={purposePasswordRecovery}
                  onChange={(e) => setPurposePasswordRecovery(e.target.checked)}
                />
                Recuperacao de senha
              </label>
            </div>

            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={driver === 'rd_nexus' ? false : normalizeMessage}
                disabled={driver === 'rd_nexus'}
                onChange={(e) => setNormalizeMessage(e.target.checked)}
              />
              <span>
                Normalizar mensagem (remove acentos)
                <span className="mt-0.5 block text-xs text-gray-500">
                  {driver === 'rd_nexus'
                    ? 'O Chat RD-Nexus precisa da barra | do modelo. A normalizacao fica desligada.'
                    : 'Recomendado apenas para SMS (limite de caracteres do padrao GSM). Para WhatsApp, geralmente deve ficar desmarcado.'}
                </span>
              </span>
            </label>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              Conta ativa
            </label>

            {error && <p className="text-sm text-red-500">{error}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                Salvar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export { DEFAULT_HTTP_CONFIG };
