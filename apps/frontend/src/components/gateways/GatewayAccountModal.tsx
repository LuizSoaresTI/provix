'use client';

import { useEffect, useState } from 'react';
import { Copy, Loader2 } from 'lucide-react';
import {
  createGatewayAccount,
  createGatewayAccountJson,
  extractApiError,
  GatewayAccountDetail,
  GatewayAccountType,
  GATEWAY_TYPE_LABELS,
  getGatewayAccount,
  updateGatewayAccount,
  updateGatewayAccountJson,
} from '@/lib/gateway-accounts';
import { getJwtProviderSlug } from '@/lib/provider-context';

type Props = {
  open: boolean;
  mode: 'create' | 'edit';
  accountId?: number;
  initialGateway?: GatewayAccountType;
  onClose: () => void;
  onSaved: () => void;
};

const inp =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900';

function somenteDigitos(valor: string, tamanho: number): string {
  return valor.replace(/\D/g, '').slice(0, tamanho);
}

export default function GatewayAccountModal({
  open,
  mode,
  accountId,
  initialGateway = 'efi',
  onClose,
  onSaved,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<GatewayAccountDetail | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [gateway, setGateway] = useState<GatewayAccountType>(initialGateway);
  const [apelido, setApelido] = useState('');
  const [sandbox, setSandbox] = useState(false);
  const [active, setActive] = useState(true);

  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [pixHolderName, setPixHolderName] = useState('');
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certPassword, setCertPassword] = useState('');
  const [sicoobCoop, setSicoobCoop] = useState('');
  const [sicoobConta, setSicoobConta] = useState('');
  const [sicoobCedente, setSicoobCedente] = useState('');
  const [sicoobContrato, setSicoobContrato] = useState('');
  const [blockDays, setBlockDays] = useState('1');
  const [finePercent, setFinePercent] = useState('2');
  const [dailyInterestPercent, setDailyInterestPercent] = useState('0.033');
  const [sicrediXApiKey, setSicrediXApiKey] = useState('');
  const [sicrediCodigo, setSicrediCodigo] = useState('');
  const [sicrediCoop, setSicrediCoop] = useState('');
  const [sicrediPosto, setSicrediPosto] = useState('');
  const [sicrediBenef, setSicrediBenef] = useState('');
  const [sicrediTipo, setSicrediTipo] = useState<'HIBRIDO' | 'NORMAL'>('HIBRIDO');
  const [sicrediQrDias, setSicrediQrDias] = useState('30');
  const [reabrirEstorno, setReabrirEstorno] = useState(false);
  const [migracaoBoletos, setMigracaoBoletos] = useState(false);
  const [autoBoleto, setAutoBoleto] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setCertFile(null);
    setClientSecret('');
    setApiKey('');
    setCertPassword('');
    setSicrediXApiKey('');
    setSicrediCodigo('');
    setCopiedKey(null);

    if (mode === 'create') {
      setGateway(initialGateway);
      setApelido('');
      setSandbox(false);
      setActive(true);
      setClientId('');
      setPixKey('');
      setPixHolderName('');
      setSicoobCoop('');
      setSicoobConta('');
      setSicoobCedente('');
      setSicoobContrato('');
      setBlockDays('1');
      setFinePercent('2');
      setDailyInterestPercent('0.033');
      setSicrediXApiKey('');
      setSicrediCodigo('');
      setSicrediCoop('');
      setSicrediPosto('');
      setSicrediBenef('');
      setSicrediTipo('HIBRIDO');
      setSicrediQrDias('30');
      setReabrirEstorno(false);
      setMigracaoBoletos(false);
      setAutoBoleto(false);
      setDetail(null);
      return;
    }

    if (!accountId) return;
    setLoading(true);
    getGatewayAccount(accountId)
      .then(({ data }) => {
        setDetail(data);
        setGateway(data.gateway);
        setApelido(data.apelido || '');
        setSandbox(!!data.sandbox);
        setActive(!!data.active);
        setClientId(data.client_id || '');
        setPixKey(data.pix_key || data.sicoob_pix_key || '');
        setPixHolderName(data.pix_holder_name || '');
        setSicoobCoop(data.sicoob_numero_cooperativa || '');
        setSicoobConta(data.sicoob_numero_conta || '');
        setSicoobCedente(data.sicoob_conta_cedente || '');
        setSicoobContrato(data.sicoob_numero_contrato_cobranca || '');
        setBlockDays(String(data.block_days_after_due ?? 1));
        setFinePercent(String(data.fine_percent ?? 2));
        setDailyInterestPercent(String(data.daily_interest_percent ?? 0.033));
        setSicrediXApiKey('');
        setSicrediCodigo('');
        setSicrediCoop(data.sicredi_cooperativa || '');
        setSicrediPosto(data.sicredi_posto || '');
        setSicrediBenef(data.sicredi_codigo_beneficiario || '');
        setSicrediTipo(data.sicredi_tipo_cobranca === 'NORMAL' ? 'NORMAL' : 'HIBRIDO');
        setSicrediQrDias(String(data.qr_validade_apos_vencimento_dias ?? 30));
        setReabrirEstorno(!!data.reabrir_fatura_estorno);
        setMigracaoBoletos(!!data.migracao_boletos_habilitada);
        setAutoBoleto(!!data.auto_boleto);
      })
      .catch((err) => setError(extractApiError(err, 'Erro ao carregar conta')))
      .finally(() => setLoading(false));
  }, [open, mode, accountId, initialGateway]);

  if (!open) return null;

  const isEdit = mode === 'edit';
  const effectiveGateway = isEdit ? detail?.gateway || gateway : gateway;
  const certConfigured = detail?.cert_configured;
  const apiBase = (process.env.NEXT_PUBLIC_API_URL || 'https://app.provixisp.com.br/api').replace(
    /\/$/,
    '',
  );
  const providerSlug = getJwtProviderSlug();
  const lytexWebhookUrl =
    effectiveGateway === 'lytex' && providerSlug
      ? `${apiBase}/webhooks/lytex/${providerSlug}`
      : '';

  const appendBilling = (fd: FormData) => {
    fd.append('block_days_after_due', blockDays || '1');
    const fine = parseFloat(finePercent.replace(',', '.'));
    const daily = parseFloat(dailyInterestPercent.replace(',', '.'));
    if (!Number.isNaN(fine)) fd.append('fine_percent', String(fine));
    if (!Number.isNaN(daily)) fd.append('daily_interest_percent', String(daily));
  };

  const billingJsonFields = () => {
    const fine = parseFloat(finePercent.replace(',', '.'));
    const daily = parseFloat(dailyInterestPercent.replace(',', '.'));
    const fields: Record<string, number> = {
      block_days_after_due: Number(blockDays) || 1,
    };
    if (!Number.isNaN(fine)) fields.fine_percent = fine;
    if (!Number.isNaN(daily)) fields.daily_interest_percent = daily;
    return fields;
  };

  const buildEfiFormData = (): FormData => {
    const fd = new FormData();
    fd.append('gateway', 'efi');
    fd.append('apelido', apelido.trim());
    fd.append('sandbox', sandbox ? 'true' : 'false');
    fd.append('active', active ? 'true' : 'false');
    fd.append('client_id', clientId.trim());
    fd.append('client_secret', clientSecret.trim());
    if (pixKey.trim()) fd.append('pix_key', pixKey.trim());
    appendBilling(fd);
    if (certFile) fd.append('cert', certFile);
    return fd;
  };

  const buildSicoobFormData = (): FormData => {
    const fd = new FormData();
    fd.append('gateway', 'sicoob');
    fd.append('apelido', apelido.trim());
    fd.append('sandbox', sandbox ? 'true' : 'false');
    fd.append('active', active ? 'true' : 'false');
    fd.append('client_id', clientId.trim());
    fd.append('numero_cooperativa', sicoobCoop.trim());
    fd.append('numero_conta', sicoobConta.trim());
    fd.append('sicoob_conta_cedente', sicoobCedente.trim());
    if (sicoobContrato.trim()) fd.append('sicoob_numero_contrato_cobranca', sicoobContrato.trim());
    fd.append('pix_key', pixKey.trim());
    appendBilling(fd);
    if (certPassword.trim()) fd.append('cert_password', certPassword.trim());
    if (certFile) fd.append('cert', certFile);
    return fd;
  };

  const validate = (): string | null => {
    if (!apelido.trim()) return 'Informe o apelido da conta';
    if (effectiveGateway === 'efi') {
      if (!clientId.trim()) return 'Informe o Client ID';
      if (!isEdit && !clientSecret.trim()) return 'Informe o Client Secret';
    }
    if (effectiveGateway === 'asaas') {
      if (!isEdit && !apiKey.trim()) return 'Informe a API Key';
    }
    if (effectiveGateway === 'sicoob') {
      const missing: string[] = [];
      if (!clientId.trim()) missing.push('Client ID');
      if (!sicoobCoop.trim()) missing.push('Cooperativa');
      if (!sicoobConta.trim()) missing.push('Conta corrente');
      if (!sicoobCedente.trim()) missing.push('Conta cedente');
      if (!pixKey.trim()) missing.push('Chave PIX');
      if (!isEdit && !certFile) missing.push('Certificado (.pfx)');
      if (!isEdit && !certPassword.trim()) missing.push('Senha do certificado');
      if (isEdit && certFile && !certPassword.trim()) missing.push('Senha do certificado (obrigatoria ao enviar novo .pfx)');
      if (missing.length) return `Preencha: ${missing.join(', ')}`;
    }
    if (effectiveGateway === 'internal') {
      if (!pixKey.trim()) return 'Informe a chave PIX';
      if (!pixHolderName.trim()) return 'Informe o nome do titular da chave Pix';
    }
    if (effectiveGateway === 'lytex') {
      if (!clientId.trim()) return 'Informe o Client ID';
      if (!isEdit && !clientSecret.trim()) return 'Informe o Client Secret';
    }
    if (effectiveGateway === 'sicredi') {
      if (!isEdit && !sicrediXApiKey.trim()) return 'Informe a chave da aplicacao (x-api-key)';
      if (!isEdit && !sicrediCodigo.trim()) return 'Informe o codigo de acesso';
      if (!/^\d{4}$/.test(sicrediCoop)) return 'Cooperativa deve ter 4 digitos';
      if (!/^\d{2}$/.test(sicrediPosto)) return 'Posto deve ter 2 digitos';
      if (!/^\d{5}$/.test(sicrediBenef)) return 'Codigo do beneficiario deve ter 5 digitos';
      if (sicrediTipo === 'HIBRIDO') {
        const dias = Number(sicrediQrDias);
        if (!Number.isInteger(dias) || dias < 1 || dias > 365) {
          return 'Validade do QR Code deve ser de 1 a 365 dias';
        }
      }
    }
    return null;
  };

  const buildSicrediPayload = (creating: boolean): Record<string, unknown> => {
    const payload: Record<string, unknown> = {
      apelido: apelido.trim(),
      sandbox,
      active,
      sicredi_cooperativa: sicrediCoop,
      sicredi_posto: sicrediPosto,
      sicredi_codigo_beneficiario: sicrediBenef,
      sicredi_tipo_cobranca: sicrediTipo,
      qr_validade_apos_vencimento_dias: Number(sicrediQrDias) || 30,
      reabrir_fatura_estorno: reabrirEstorno,
      migracao_boletos_habilitada: migracaoBoletos,
      auto_boleto: autoBoleto,
      ...billingJsonFields(),
    };
    if (creating) payload.gateway = 'sicredi';
    if (sicrediXApiKey.trim()) payload.x_api_key = sicrediXApiKey.trim();
    if (sicrediCodigo.trim()) payload.codigo_acesso = sicrediCodigo.trim();
    return payload;
  };

  const handleSave = async () => {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setBusy(true);
    setError('');
    try {
      if (mode === 'create') {
        if (effectiveGateway === 'efi' || effectiveGateway === 'sicoob') {
          const fd = effectiveGateway === 'efi' ? buildEfiFormData() : buildSicoobFormData();
          await createGatewayAccount(fd);
        } else if (effectiveGateway === 'asaas') {
          const fd = new FormData();
          fd.append('gateway', 'asaas');
          fd.append('apelido', apelido.trim());
          fd.append('sandbox', sandbox ? 'true' : 'false');
          fd.append('active', active ? 'true' : 'false');
          fd.append('api_key', apiKey.trim());
          appendBilling(fd);
          await createGatewayAccount(fd);
        } else if (effectiveGateway === 'lytex') {
          const fd = new FormData();
          fd.append('gateway', 'lytex');
          fd.append('apelido', apelido.trim());
          fd.append('sandbox', sandbox ? 'true' : 'false');
          fd.append('active', active ? 'true' : 'false');
          fd.append('client_id', clientId.trim());
          fd.append('client_secret', clientSecret.trim());
          appendBilling(fd);
          await createGatewayAccount(fd);
        } else if (effectiveGateway === 'sicredi') {
          await createGatewayAccountJson(buildSicrediPayload(true));
        } else {
          const fd = new FormData();
          fd.append('gateway', 'internal');
          fd.append('apelido', apelido.trim());
          fd.append('sandbox', sandbox ? 'true' : 'false');
          fd.append('active', active ? 'true' : 'false');
          fd.append('pix_key', pixKey.trim());
          fd.append('pix_holder_name', pixHolderName.trim());
          appendBilling(fd);
          await createGatewayAccount(fd);
        }
      } else if (accountId) {
        if (effectiveGateway === 'efi' || effectiveGateway === 'sicoob') {
          const fd = effectiveGateway === 'efi' ? buildEfiFormData() : buildSicoobFormData();
          await updateGatewayAccount(accountId, fd);
        } else if (effectiveGateway === 'asaas') {
          const payload: Record<string, unknown> = {
            apelido: apelido.trim(),
            sandbox,
            active,
            ...billingJsonFields(),
          };
          if (apiKey.trim()) payload.api_key = apiKey.trim();
          await updateGatewayAccountJson(accountId, payload);
        } else if (effectiveGateway === 'lytex') {
          const payload: Record<string, unknown> = {
            apelido: apelido.trim(),
            sandbox,
            active,
            client_id: clientId.trim(),
            ...billingJsonFields(),
          };
          if (clientSecret.trim()) payload.client_secret = clientSecret.trim();
          await updateGatewayAccountJson(accountId, payload);
        } else if (effectiveGateway === 'sicredi') {
          await updateGatewayAccountJson(accountId, buildSicrediPayload(false));
        } else {
          await updateGatewayAccountJson(accountId, {
            apelido: apelido.trim(),
            sandbox,
            active,
            pix_key: pixKey.trim(),
            pix_holder_name: pixHolderName.trim(),
            ...billingJsonFields(),
          });
        }
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(extractApiError(err, 'Erro ao salvar conta'));
    } finally {
      setBusy(false);
    }
  };

  const copyWebhook = async (key: string, url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const title =
    mode === 'create'
      ? `Nova conta — ${GATEWAY_TYPE_LABELS[gateway]}`
      : `Editar conta — ${detail ? GATEWAY_TYPE_LABELS[detail.gateway] : ''}`;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 shadow-xl dark:border-gray-800 dark:bg-[#111111]">
        <h3 className="text-lg font-semibold">{title}</h3>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {mode === 'create' && (
              <div>
                <label className="mb-1 block text-sm font-medium">Tipo de gateway</label>
                <select
                  value={gateway}
                  onChange={(e) => setGateway(e.target.value as GatewayAccountType)}
                  className={inp}
                >
                  {(Object.keys(GATEWAY_TYPE_LABELS) as GatewayAccountType[]).map((g) => (
                    <option key={g} value={g}>
                      {GATEWAY_TYPE_LABELS[g]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-sm font-medium">Apelido</label>
              <input
                className={inp}
                placeholder="Ex.: Sicoob Matriz, Efi Secundaria"
                value={apelido}
                onChange={(e) => setApelido(e.target.value)}
              />
            </div>

            {(effectiveGateway !== 'sicredi' || isEdit) && (
              <div className="flex flex-wrap gap-4">
                {effectiveGateway !== 'sicredi' && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={sandbox} onChange={(e) => setSandbox(e.target.checked)} />
                    Sandbox
                  </label>
                )}
                {isEdit && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                    Conta ativa
                  </label>
                )}
              </div>
            )}
            {effectiveGateway === 'lytex' && (
              <p className="text-xs text-gray-500">
                Sandbox e producao usam Client ID diferentes no painel Lytex. Marque Sandbox
                somente se as chaves vieram do ambiente sandbox.
              </p>
            )}

            {effectiveGateway === 'efi' && (
              <>
                <input className={inp} placeholder="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} />
                <input
                  className={inp}
                  type="password"
                  placeholder={isEdit ? 'Client Secret (vazio = mantem atual)' : 'Client Secret'}
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                />
                {isEdit && (
                  <p className="text-xs text-gray-500">Deixe o Client Secret em branco para manter o valor atual.</p>
                )}
                <input className={inp} placeholder="Chave PIX (opcional)" value={pixKey} onChange={(e) => setPixKey(e.target.value)} />
                <div>
                  <label className="mb-1 block text-sm font-medium">Certificado .p12</label>
                  <input type="file" accept=".p12,.pfx" onChange={(e) => setCertFile(e.target.files?.[0] || null)} className="text-sm" />
                  {isEdit && certConfigured && (
                    <p className="mt-1 text-xs text-gray-500">Certificado ja configurado. Envie novo arquivo apenas para substituir.</p>
                  )}
                </div>
              </>
            )}

            {effectiveGateway === 'asaas' && (
              <>
                <input
                  className={inp}
                  type="password"
                  placeholder={isEdit ? 'API Key (vazio = mantem atual)' : 'API Key'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                />
                {isEdit && detail?.api_key_preview && (
                  <p className="text-xs text-gray-500">
                    Chave atual: {detail.api_key_preview}. Deixe em branco para manter.
                  </p>
                )}
              </>
            )}

            {effectiveGateway === 'sicoob' && (
              <>
                {sandbox && (
                  <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                    Modo Sandbox: homologacao Sicoob. Para producao real, desmarque Sandbox.
                  </p>
                )}
                <input className={inp} placeholder="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} />
                <input className={inp} placeholder="Cooperativa" value={sicoobCoop} onChange={(e) => setSicoobCoop(e.target.value)} />
                <input className={inp} placeholder="Conta corrente" value={sicoobConta} onChange={(e) => setSicoobConta(e.target.value)} />
                <input className={inp} placeholder="Conta cedente" value={sicoobCedente} onChange={(e) => setSicoobCedente(e.target.value)} />
                <input className={inp} placeholder="Contrato cobranca (opcional)" value={sicoobContrato} onChange={(e) => setSicoobContrato(e.target.value)} />
                <input className={inp} placeholder="Chave PIX" value={pixKey} onChange={(e) => setPixKey(e.target.value)} />
                <input
                  className={inp}
                  type="password"
                  placeholder={isEdit ? 'Senha do certificado (vazio = mantem)' : 'Senha do certificado (.pfx)'}
                  value={certPassword}
                  onChange={(e) => setCertPassword(e.target.value)}
                />
                <p className="text-xs text-gray-500">
                  Senha definida ao baixar o certificado no portal Sicoob. Em edicao, deixe em branco para manter a senha atual.
                </p>
                <div>
                  <label className="mb-1 block text-sm font-medium">Certificado .pfx</label>
                  <input type="file" accept=".pfx,.p12" onChange={(e) => setCertFile(e.target.files?.[0] || null)} className="text-sm" />
                  {isEdit && certConfigured && (
                    <p className="mt-1 text-xs text-gray-500">Certificado ja configurado. Envie novo arquivo apenas para substituir.</p>
                  )}
                </div>
              </>
            )}

            {effectiveGateway === 'internal' && (
              <>
                <input className={inp} placeholder="Chave PIX" value={pixKey} onChange={(e) => setPixKey(e.target.value)} />
                <div>
                  <label className="mb-1 block text-sm font-medium">Nome do Titular da Chave Pix</label>
                  <input
                    className={inp}
                    placeholder="Ex.: BRUNO DE FARIAS MOREIRA"
                    value={pixHolderName}
                    onChange={(e) => setPixHolderName(e.target.value)}
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Digite EXATAMENTE como aparece no aplicativo do banco onde a chave Pix foi criada. Um nome
                    diferente do titular real pode fazer o banco do pagador rejeitar o pagamento por suspeita de
                    fraude.
                  </p>
                </div>
              </>
            )}

            {effectiveGateway === 'lytex' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSave();
                }}
                autoComplete="off"
                className="space-y-3"
              >
                <input className={inp} placeholder="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} />
                <input
                  className={inp}
                  type="password"
                  autoComplete="new-password"
                  placeholder={isEdit ? 'Client Secret (vazio = mantem atual)' : 'Client Secret'}
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                />
                {isEdit && (
                  <p className="text-xs text-gray-500">Deixe o Client Secret em branco para manter o valor atual.</p>
                )}
                {lytexWebhookUrl && (
                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-900/50">
                    <p className="mb-1 text-sm font-medium">URL de webhook</p>
                    <p className="mb-2 text-xs text-gray-500">
                      Cole esta URL no painel Lytex em Configuracoes &gt; Integracoes &gt; API
                      (notificacao de pagamentos). Nao ha registro automatico via API.
                    </p>
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 break-all text-xs">{lytexWebhookUrl}</p>
                      <button
                        type="button"
                        onClick={() => copyWebhook('payment', lytexWebhookUrl)}
                        className="shrink-0 rounded border border-gray-200 p-1.5 hover:bg-white dark:border-gray-700 dark:hover:bg-gray-800"
                        title="Copiar URL"
                      >
                        <Copy size={14} />
                      </button>
                      {copiedKey === 'payment' && <span className="text-xs text-green-600">Copiado</span>}
                    </div>
                  </div>
                )}
              </form>
            )}

            {effectiveGateway === 'sicredi' && (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-sm font-medium">Ambiente</label>
                  <select
                    className={inp}
                    value={sandbox ? 'sandbox' : 'producao'}
                    onChange={(e) => setSandbox(e.target.value === 'sandbox')}
                  >
                    <option value="sandbox">Sandbox</option>
                    <option value="producao">Producao</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Chave da aplicacao (x-api-key)</label>
                  <input
                    className={inp}
                    type="password"
                    name="x_api_key"
                    autoComplete="new-password"
                    data-case="preserve"
                    value={sicrediXApiKey}
                    placeholder={
                      isEdit && detail?.x_api_key_configurada
                        ? 'Configurada - deixe em branco para manter'
                        : 'Chave da aplicacao'
                    }
                    onChange={(e) => setSicrediXApiKey(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Codigo de acesso</label>
                  <input
                    className={inp}
                    type="password"
                    name="codigo_acesso"
                    autoComplete="new-password"
                    data-case="preserve"
                    value={sicrediCodigo}
                    placeholder={
                      isEdit && detail?.codigo_acesso_configurado
                        ? 'Configurada - deixe em branco para manter'
                        : 'Codigo de acesso'
                    }
                    onChange={(e) => setSicrediCodigo(e.target.value)}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-sm font-medium">Cooperativa</label>
                    <input
                      className={inp}
                      inputMode="numeric"
                      maxLength={4}
                      value={sicrediCoop}
                      placeholder="0000"
                      onChange={(e) => setSicrediCoop(somenteDigitos(e.target.value, 4))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium">Posto</label>
                    <input
                      className={inp}
                      inputMode="numeric"
                      maxLength={2}
                      value={sicrediPosto}
                      placeholder="00"
                      onChange={(e) => setSicrediPosto(somenteDigitos(e.target.value, 2))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium">Codigo do beneficiario</label>
                    <input
                      className={inp}
                      inputMode="numeric"
                      maxLength={5}
                      value={sicrediBenef}
                      placeholder="00000"
                      onChange={(e) => setSicrediBenef(somenteDigitos(e.target.value, 5))}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Modalidade do boleto</label>
                  <select
                    className={inp}
                    value={sicrediTipo}
                    onChange={(e) => setSicrediTipo(e.target.value === 'NORMAL' ? 'NORMAL' : 'HIBRIDO')}
                  >
                    <option value="HIBRIDO">Hibrido (boleto + Pix)</option>
                    <option value="NORMAL">Tradicional</option>
                  </select>
                  <p className="mt-1 text-xs text-gray-500">
                    Hibrido exige a modalidade habilitada pela cooperativa no Portal PJ.
                  </p>
                </div>
                {sicrediTipo === 'HIBRIDO' && (
                  <div>
                    <label className="mb-1 block text-sm font-medium">Validade do QR Code apos o vencimento (dias)</label>
                    <input
                      className={inp}
                      inputMode="numeric"
                      value={sicrediQrDias}
                      onChange={(e) => setSicrediQrDias(somenteDigitos(e.target.value, 3))}
                    />
                  </div>
                )}
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={autoBoleto}
                    onChange={(e) => setAutoBoleto(e.target.checked)}
                  />
                  <span>Geracao automatica de boleto</span>
                </label>
                {isEdit && detail?.is_default && (
                  <p className="text-xs text-gray-500">Conta padrao deste tipo.</p>
                )}
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={reabrirEstorno}
                    onChange={(e) => setReabrirEstorno(e.target.checked)}
                  />
                  <span>
                    <span className="block">Reabrir fatura automaticamente em caso de estorno</span>
                    <span className="mt-1 block text-xs text-gray-500">
                      O estorno sempre gera alerta. Marque para tambem reabrir a fatura sozinho.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={migracaoBoletos}
                    onChange={(e) => setMigracaoBoletos(e.target.checked)}
                  />
                  <span>
                    <span className="block">Habilitar migracao de boletos existentes</span>
                    <span className="mt-1 block text-xs text-gray-500">
                      Permite vincular boletos ja registrados no Sicredi por outro sistema. A importacao fica disponivel nesta conta.
                    </span>
                  </span>
                </label>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">
                  {effectiveGateway === 'sicredi' ? 'Multa (%)' : 'Multa por atraso (%)'}
                </label>
                <input
                  className={inp}
                  inputMode="decimal"
                  value={finePercent}
                  onChange={(e) => setFinePercent(e.target.value)}
                  placeholder="2"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">
                  {effectiveGateway === 'sicredi' ? 'Juros ao dia (%)' : 'Juros diario (%)'}
                </label>
                <input
                  className={inp}
                  inputMode="decimal"
                  value={dailyInterestPercent}
                  onChange={(e) => setDailyInterestPercent(e.target.value)}
                  placeholder="0.033"
                />
                {effectiveGateway === 'sicredi' && (
                  <p className="mt-1 text-xs text-gray-500">
                    Enviado ao Sicredi como juro mensal equivalente (x 30).
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Dias tolerancia bloqueio</label>
              <input className={inp} value={blockDays} onChange={(e) => setBlockDays(e.target.value)} />
              <p className="mt-1 text-xs text-gray-500">
                Dias apos o vencimento em que o sistema espera o cliente pagar e o banco confirmar,
                antes de bloquear. Depois desse prazo, a liberacao so ocorre por promessa de pagamento,
                dentro das regras do provedor em Contas Portadoras.
              </p>
            </div>

            {isEdit &&
              effectiveGateway !== 'lytex' &&
              effectiveGateway !== 'sicredi' &&
              detail?.webhook_urls &&
              Object.keys(detail.webhook_urls).length > 0 && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-900/50">
                <p className="mb-2 text-sm font-medium">URLs de webhook desta conta</p>
                <p className="mb-3 text-xs text-gray-500">
                  Cadastre estas URLs no painel do gateway (Efi, Asaas ou Sicoob) quando for uma conta nova.
                </p>
                <div className="space-y-2">
                  {Object.entries(detail.webhook_urls).map(([key, url]) => (
                    <div key={key} className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium uppercase text-gray-500">{key}</p>
                        <p className="break-all text-xs">{url}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyWebhook(key, url)}
                        className="shrink-0 rounded border border-gray-200 p-1.5 hover:bg-white dark:border-gray-700 dark:hover:bg-gray-800"
                        title="Copiar URL"
                      >
                        <Copy size={14} />
                      </button>
                      {copiedKey === key && <span className="text-xs text-green-600">Copiado</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {error && <p className="text-sm text-red-600">{error}</p>}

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
                type="button"
                onClick={handleSave}
                disabled={busy}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
