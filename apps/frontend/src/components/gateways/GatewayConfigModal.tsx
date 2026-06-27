'use client';

import { useEffect, useState } from 'react';
import api, {
  registerSicoobWebhook,
  registerSicoobWebhookBoleto,
  saveAsaasConfig,
  saveInternalConfig,
  saveSicoobConfig,
} from '@/lib/api';

type GatewayId = 'efi' | 'asaas' | 'sicoob' | 'internal';

type Props = {
  open: boolean;
  gateway: GatewayId | null;
  efiConfig: Record<string, unknown> | null;
  asaasConfig: Record<string, unknown> | null;
  sicoobConfig: Record<string, unknown> | null;
  internalConfig: Record<string, unknown> | null;
  providerSlug: string;
  onClose: () => void;
  onSaved: () => void;
};

const inp =
  'w-full rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm dark:border-gray-700';

export default function GatewayConfigModal({
  open,
  gateway,
  efiConfig,
  asaasConfig,
  sicoobConfig,
  internalConfig,
  providerSlug,
  onClose,
  onSaved,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [efiSandbox, setEfiSandbox] = useState(true);
  const [efiClientId, setEfiClientId] = useState('');
  const [efiClientSecret, setEfiClientSecret] = useState('');
  const [efiPixKey, setEfiPixKey] = useState('');
  const [efiCert, setEfiCert] = useState<File | null>(null);
  const [efiBlockDays, setEfiBlockDays] = useState('3');

  const [asaasSandbox, setAsaasSandbox] = useState(true);
  const [asaasApiKey, setAsaasApiKey] = useState('');
  const [asaasBlockDays, setAsaasBlockDays] = useState('3');

  const [sicoobSandbox, setSicoobSandbox] = useState(true);
  const [sicoobClientId, setSicoobClientId] = useState('');
  const [sicoobCoop, setSicoobCoop] = useState('');
  const [sicoobConta, setSicoobConta] = useState('');
  const [sicoobCedente, setSicoobCedente] = useState('');
  const [sicoobContrato, setSicoobContrato] = useState('');
  const [sicoobPixKey, setSicoobPixKey] = useState('');
  const [sicoobCertPassword, setSicoobCertPassword] = useState('');
  const [sicoobCert, setSicoobCert] = useState<File | null>(null);
  const [sicoobBlockDays, setSicoobBlockDays] = useState('3');

  const [internalPixKey, setInternalPixKey] = useState('');
  const [internalMerchant, setInternalMerchant] = useState('');
  const [internalCity, setInternalCity] = useState('');

  const apiBase = process.env.NEXT_PUBLIC_API_URL || 'https://app.provixisp.com.br/api';

  useEffect(() => {
    if (!open || !gateway) return;
    setError('');
    if (gateway === 'efi' && efiConfig) {
      setEfiSandbox(!!efiConfig.sandbox);
      setEfiClientId(String(efiConfig.client_id || ''));
      setEfiPixKey(String(efiConfig.pix_key || ''));
      setEfiBlockDays(String(efiConfig.block_days_after_due ?? 3));
    }
    if (gateway === 'asaas' && asaasConfig) {
      setAsaasSandbox(!!asaasConfig.sandbox);
      setAsaasBlockDays(String(asaasConfig.block_days_after_due ?? 3));
    }
    if (gateway === 'sicoob' && sicoobConfig) {
      setSicoobSandbox(!!sicoobConfig.sandbox);
      setSicoobClientId(String(sicoobConfig.client_id || ''));
      setSicoobCoop(String(sicoobConfig.sicoob_numero_cooperativa || ''));
      setSicoobConta(String(sicoobConfig.sicoob_numero_conta || ''));
      setSicoobCedente(String(sicoobConfig.sicoob_conta_cedente || ''));
      setSicoobContrato(String(sicoobConfig.sicoob_numero_contrato_cobranca || ''));
      setSicoobPixKey(String(sicoobConfig.pix_key || ''));
      setSicoobBlockDays(String(sicoobConfig.block_days_after_due ?? 3));
    }
    if (gateway === 'internal' && internalConfig) {
      setInternalPixKey(String(internalConfig.pix_key || ''));
      setInternalMerchant(String(internalConfig.merchant_name || ''));
      setInternalCity(String(internalConfig.merchant_city || ''));
    }
  }, [open, gateway, efiConfig, asaasConfig, sicoobConfig, internalConfig]);

  if (!open || !gateway) return null;

  const titles: Record<GatewayId, string> = {
    efi: 'Configurar Efi',
    asaas: 'Configurar Asaas',
    sicoob: 'Configurar Sicoob',
    internal: 'Configurar Cobranca Interna',
  };

  const handleSaveEfi = async () => {
    const fd = new FormData();
    fd.append('sandbox', String(efiSandbox));
    fd.append('client_id', efiClientId);
    fd.append('client_secret', efiClientSecret);
    if (efiPixKey) fd.append('pix_key', efiPixKey);
    fd.append('block_days_after_due', efiBlockDays);
    if (efiCert) fd.append('cert', efiCert);
    await api.post('/isp/gateways/efi/config', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  };

  const handleSave = async () => {
    setBusy(true);
    setError('');
    try {
      if (gateway === 'efi') {
        if (!efiClientId || (!efiConfig && (!efiClientSecret || !efiCert))) {
          setError('Preencha Client ID, Secret e certificado');
          return;
        }
        await handleSaveEfi();
      } else if (gateway === 'asaas') {
        if (!asaasApiKey) {
          setError('Informe a API Key');
          return;
        }
        await saveAsaasConfig({
          sandbox: asaasSandbox,
          api_key: asaasApiKey,
          block_days_after_due: Number(asaasBlockDays) || 3,
        });
      } else if (gateway === 'sicoob') {
        if (!sicoobClientId || !sicoobCoop || !sicoobConta || !sicoobCedente || !sicoobPixKey) {
          setError('Preencha os campos obrigatorios do Sicoob');
          return;
        }
        const fd = new FormData();
        fd.append('sandbox', String(sicoobSandbox));
        fd.append('client_id', sicoobClientId);
        fd.append('numero_cooperativa', sicoobCoop);
        fd.append('numero_conta', sicoobConta);
        fd.append('sicoob_conta_cedente', sicoobCedente);
        if (sicoobContrato) fd.append('sicoob_numero_contrato_cobranca', sicoobContrato);
        fd.append('pix_key', sicoobPixKey);
        fd.append('block_days_after_due', sicoobBlockDays);
        if (sicoobCertPassword) fd.append('cert_password', sicoobCertPassword);
        if (sicoobCert) fd.append('cert', sicoobCert);
        await saveSicoobConfig(fd);
      } else {
        if (!internalPixKey || !internalMerchant || !internalCity) {
          setError('Preencha chave PIX, nome e cidade');
          return;
        }
        await saveInternalConfig({
          pix_key: internalPixKey,
          merchant_name: internalMerchant,
          merchant_city: internalCity,
        });
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string | string[] } } };
      const msg = apiErr.response?.data?.message;
      setError(Array.isArray(msg) ? msg.join(', ') : msg || 'Erro ao salvar configuracao');
    } finally {
      setBusy(false);
    }
  };

  const webhookPix = `${apiBase}/webhooks/sicoob/pix/${providerSlug}`;
  const webhookBoleto = `${apiBase}/webhooks/sicoob/boleto/${providerSlug}`;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
        <h3 className="text-lg font-semibold">{titles[gateway]}</h3>

        {gateway === 'efi' && (
          <div className="mt-4 space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={efiSandbox} onChange={(e) => setEfiSandbox(e.target.checked)} />
              Sandbox
            </label>
            <input className={inp} placeholder="Client ID" value={efiClientId} onChange={(e) => setEfiClientId(e.target.value)} />
            <input className={inp} type="password" placeholder="Client Secret" value={efiClientSecret} onChange={(e) => setEfiClientSecret(e.target.value)} />
            <input className={inp} placeholder="Chave PIX (opcional)" value={efiPixKey} onChange={(e) => setEfiPixKey(e.target.value)} />
            <input type="file" accept=".p12,.pfx" onChange={(e) => setEfiCert(e.target.files?.[0] || null)} className="text-sm" />
            <input className={inp} placeholder="Dias tolerancia bloqueio" value={efiBlockDays} onChange={(e) => setEfiBlockDays(e.target.value)} />
          </div>
        )}

        {gateway === 'asaas' && (
          <div className="mt-4 space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={asaasSandbox} onChange={(e) => setAsaasSandbox(e.target.checked)} />
              Sandbox
            </label>
            <input className={inp} type="password" placeholder="API Key" value={asaasApiKey} onChange={(e) => setAsaasApiKey(e.target.value)} />
            <input className={inp} placeholder="Dias tolerancia bloqueio" value={asaasBlockDays} onChange={(e) => setAsaasBlockDays(e.target.value)} />
          </div>
        )}

        {gateway === 'sicoob' && (
          <div className="mt-4 space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={sicoobSandbox} onChange={(e) => setSicoobSandbox(e.target.checked)} />
              Sandbox
            </label>
            <input className={inp} placeholder="Client ID" value={sicoobClientId} onChange={(e) => setSicoobClientId(e.target.value)} />
            <input className={inp} placeholder="Cooperativa" value={sicoobCoop} onChange={(e) => setSicoobCoop(e.target.value)} />
            <input className={inp} placeholder="Conta corrente" value={sicoobConta} onChange={(e) => setSicoobConta(e.target.value)} />
            <input className={inp} placeholder="Conta cedente" value={sicoobCedente} onChange={(e) => setSicoobCedente(e.target.value)} />
            <input className={inp} placeholder="Contrato cobranca (opcional)" value={sicoobContrato} onChange={(e) => setSicoobContrato(e.target.value)} />
            <input className={inp} placeholder="Chave PIX" value={sicoobPixKey} onChange={(e) => setSicoobPixKey(e.target.value)} />
            <input className={inp} type="password" placeholder="Senha do certificado" value={sicoobCertPassword} onChange={(e) => setSicoobCertPassword(e.target.value)} />
            <input type="file" accept=".p12,.pfx" onChange={(e) => setSicoobCert(e.target.files?.[0] || null)} className="text-sm" />
            {sicoobConfig && (
              <p className="text-xs text-gray-500">Certificado configurado. Envie novo arquivo apenas para substituir.</p>
            )}
            <input className={inp} placeholder="Dias tolerancia bloqueio" value={sicoobBlockDays} onChange={(e) => setSicoobBlockDays(e.target.value)} />
            <div className="rounded-lg bg-gray-50 p-3 text-xs break-all dark:bg-gray-900/50">
              <p>Webhook PIX: {webhookPix}</p>
              <p className="mt-1">Webhook Boleto: {webhookBoleto}</p>
            </div>
            {sicoobConfig && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded border border-gray-200 px-3 py-1 text-xs dark:border-gray-700"
                  onClick={async () => {
                    try {
                      await registerSicoobWebhook();
                      alert('Webhook PIX registrado');
                    } catch {
                      alert('Erro ao registrar webhook PIX');
                    }
                  }}
                >
                  Registrar Webhook PIX
                </button>
                <button
                  type="button"
                  className="rounded border border-gray-200 px-3 py-1 text-xs dark:border-gray-700"
                  onClick={async () => {
                    try {
                      await registerSicoobWebhookBoleto();
                      alert('Webhook Boleto registrado');
                    } catch {
                      alert('Erro ao registrar webhook Boleto');
                    }
                  }}
                >
                  Registrar Webhook Boleto
                </button>
              </div>
            )}
          </div>
        )}

        {gateway === 'internal' && (
          <div className="mt-4 space-y-3">
            <input className={inp} placeholder="Chave PIX" value={internalPixKey} onChange={(e) => setInternalPixKey(e.target.value)} />
            <input className={inp} placeholder="Nome recebedor" value={internalMerchant} onChange={(e) => setInternalMerchant(e.target.value)} />
            <input className={inp} placeholder="Cidade" value={internalCity} onChange={(e) => setInternalCity(e.target.value)} />
          </div>
        )}

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700">
            Cancelar
          </button>
          <button type="button" onClick={handleSave} disabled={busy} className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}
