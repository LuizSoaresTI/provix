'use client';

import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, X } from 'lucide-react';
import api, { getAsaasConfig, saveAsaasConfig, saveInternalConfig } from '@/lib/api';

type GatewayType = 'efi' | 'asaas' | 'internal';

type Props = {
  open: boolean;
  gateway: GatewayType | null;
  efiConfig: Record<string, unknown> | null;
  asaasConfig: Record<string, unknown> | null;
  internalConfig: Record<string, unknown> | null;
  providerSlug: string;
  onClose: () => void;
  onSaved: () => void;
};

const inp =
  'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

export default function GatewayConfigModal({
  open,
  gateway,
  efiConfig,
  asaasConfig,
  internalConfig,
  providerSlug,
  onClose,
  onSaved,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showAsaasKey, setShowAsaasKey] = useState(false);
  const [certFile, setCertFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [efiForm, setEfiForm] = useState({
    sandbox: true,
    client_id: '',
    client_secret: '',
    pix_key: '',
    auto_boleto: false,
    auto_boleto_months: 6,
    block_days_after_due: 1,
  });
  const [asaasForm, setAsaasForm] = useState({
    sandbox: true,
    api_key: '',
    auto_boleto: false,
    auto_boleto_months: 6,
    block_days_after_due: 1,
  });
  const [internalForm, setInternalForm] = useState({
    pix_key: '',
    pix_key_type: '' as '' | 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp',
    merchant_name: '',
    merchant_city: '',
    fine_percent: 2,
    daily_interest_percent: 0.033,
  });

  const renderBillingSection = (
    form: { auto_boleto: boolean; auto_boleto_months: number; block_days_after_due: number },
    onChange: (patch: Partial<typeof form>) => void,
  ) => (
    <div className="border-t border-gray-200 dark:border-gray-700 pt-4 space-y-3">
      <h4 className="text-sm font-semibold">Cobrancas</h4>
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <input
          type="checkbox"
          checked={form.auto_boleto}
          onChange={(e) => onChange({ auto_boleto: e.target.checked })}
          className="accent-[#DC2626]"
        />
        Gerar boleto/carne automaticamente ao ativar contrato
      </label>
      {form.auto_boleto && (
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              checked={form.auto_boleto_months === 6}
              onChange={() => onChange({ auto_boleto_months: 6 })}
            />
            6 meses
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              checked={form.auto_boleto_months === 12}
              onChange={() => onChange({ auto_boleto_months: 12 })}
            />
            12 meses
          </label>
        </div>
      )}
      <div>
        <label className="block text-sm font-medium mb-1">Bloqueio automatico — dias apos vencimento</label>
        <select
          value={form.block_days_after_due}
          onChange={(e) => onChange({ block_days_after_due: +e.target.value })}
          className={inp}
        >
          {[0, 1, 2, 3, 5, 7, 10, 15, 30].map((d) => (
            <option key={d} value={d}>{d} dia{d !== 1 ? 's' : ''}</option>
          ))}
        </select>
      </div>
    </div>
  );

  const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://45.169.83.155/api';
  const asaasWebhookUrl = `${apiBase}/webhooks/asaas/${providerSlug}`;

  useEffect(() => {
    if (!open || !gateway) return;
    setCertFile(null);
    setShowSecret(false);
    setShowAsaasKey(false);
    if (gateway === 'efi') {
      setEfiForm({
        sandbox: !!efiConfig?.sandbox,
        client_id: String(efiConfig?.client_id || ''),
        client_secret: '',
        pix_key: String(efiConfig?.pix_key || ''),
        auto_boleto: !!efiConfig?.auto_boleto,
        auto_boleto_months: Number(efiConfig?.auto_boleto_months) === 12 ? 12 : 6,
        block_days_after_due: Number(efiConfig?.block_days_after_due ?? 1),
      });
    } else if (gateway === 'asaas') {
      setAsaasForm({
        sandbox: !!asaasConfig?.sandbox,
        api_key: '',
        auto_boleto: !!asaasConfig?.auto_boleto,
        auto_boleto_months: Number(asaasConfig?.auto_boleto_months) === 12 ? 12 : 6,
        block_days_after_due: Number(asaasConfig?.block_days_after_due ?? 1),
      });
    } else {
      setInternalForm({
        pix_key: String(internalConfig?.pix_key || ''),
        pix_key_type: (String(internalConfig?.pix_key_type || '') || '') as typeof internalForm.pix_key_type,
        merchant_name: String(internalConfig?.merchant_name || ''),
        merchant_city: String(internalConfig?.merchant_city || ''),
        fine_percent: Number(internalConfig?.fine_percent ?? 2),
        daily_interest_percent: Number(internalConfig?.daily_interest_percent ?? 0.033),
      });
    }
  }, [open, gateway, efiConfig, asaasConfig, internalConfig]);

  if (!open || !gateway) return null;

  const handleEfiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('sandbox', String(efiForm.sandbox));
      fd.append('client_id', efiForm.client_id);
      fd.append('client_secret', efiForm.client_secret);
      if (efiForm.pix_key) fd.append('pix_key', efiForm.pix_key);
      if (certFile) fd.append('cert', certFile);
      fd.append('auto_boleto', String(efiForm.auto_boleto));
      fd.append('auto_boleto_months', String(efiForm.auto_boleto_months));
      fd.append('block_days_after_due', String(efiForm.block_days_after_due));
      await api.post('/isp/gateways/efi/config', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      onSaved();
      onClose();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao salvar configuracao Efi');
    }
    setSaving(false);
  };

  const handleAsaasSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveAsaasConfig({
        sandbox: asaasForm.sandbox,
        api_key: asaasForm.api_key,
        auto_boleto: asaasForm.auto_boleto,
        auto_boleto_months: asaasForm.auto_boleto_months,
        block_days_after_due: asaasForm.block_days_after_due,
      });
      await getAsaasConfig();
      onSaved();
      onClose();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao salvar configuracao Asaas');
    }
    setSaving(false);
  };

  const handleInternalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveInternalConfig({
        pix_key: internalForm.pix_key,
        pix_key_type: internalForm.pix_key_type || undefined,
        merchant_name: internalForm.merchant_name,
        merchant_city: internalForm.merchant_city,
        fine_percent: internalForm.fine_percent,
        daily_interest_percent: internalForm.daily_interest_percent,
      });
      onSaved();
      onClose();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao salvar Cobranca Interna');
    }
    setSaving(false);
  };

  const title =
    gateway === 'efi' ? 'Gerencianet Efi' : gateway === 'asaas' ? 'Asaas' : 'Cobranca Interna';

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-gray-800">
          <h3 className="text-lg font-semibold">Configurar {title}</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
            <X size={18} />
          </button>
        </div>

        {gateway === 'internal' ? (
          <form onSubmit={handleInternalSubmit} className="p-5 space-y-4">
            <p className="text-sm text-gray-500">
              Gere QR Code PIX com sua propria chave, sem gateway externo. A baixa e sempre manual.
            </p>
            <div>
              <label className="block text-sm font-medium mb-1">Chave PIX *</label>
              <input
                required
                value={internalForm.pix_key}
                onChange={(e) => setInternalForm({ ...internalForm, pix_key: e.target.value })}
                placeholder="CPF, CNPJ, e-mail, telefone ou EVP"
                className={inp}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Tipo da chave</label>
              <select
                value={internalForm.pix_key_type}
                onChange={(e) =>
                  setInternalForm({
                    ...internalForm,
                    pix_key_type: e.target.value as typeof internalForm.pix_key_type,
                  })
                }
                className={inp}
              >
                <option value="">Detectar automaticamente</option>
                <option value="cpf">CPF</option>
                <option value="cnpj">CNPJ</option>
                <option value="email">E-mail</option>
                <option value="phone">Telefone</option>
                <option value="evp">Chave aleatoria (EVP)</option>
              </select>
              <p className="text-xs text-gray-500 mt-1">
                Telefone no QR Code usa formato +55DDDnumero. Se o banco rejeitar, confira o tipo.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Nome do favorecido * (max. 25)</label>
              <input
                required
                maxLength={25}
                value={internalForm.merchant_name}
                onChange={(e) => setInternalForm({ ...internalForm, merchant_name: e.target.value })}
                className={inp}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Cidade * (max. 15)</label>
              <input
                required
                maxLength={15}
                value={internalForm.merchant_city}
                onChange={(e) => setInternalForm({ ...internalForm, merchant_city: e.target.value })}
                className={inp}
              />
            </div>
            <div className="border-t border-gray-200 dark:border-gray-700 pt-4 space-y-3">
              <h4 className="text-sm font-semibold">Multa e juros (boleto PIX hibrido)</h4>
              <div>
                <label className="block text-sm font-medium mb-1">Multa apos vencimento (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={internalForm.fine_percent}
                  onChange={(e) => setInternalForm({ ...internalForm, fine_percent: +e.target.value })}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Juros ao dia apos vencimento (%)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={internalForm.daily_interest_percent}
                  onChange={(e) => setInternalForm({ ...internalForm, daily_interest_percent: +e.target.value })}
                  className={inp}
                />
              </div>
            </div>
            <button type="submit" disabled={saving} className="w-full px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {saving && <Loader2 size={14} className="animate-spin" />}
              Salvar configuracao
            </button>
          </form>
        ) : gateway === 'efi' ? (
          <form onSubmit={handleEfiSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">Ambiente</label>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setEfiForm({ ...efiForm, sandbox: true })}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${efiForm.sandbox ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}
                >
                  Sandbox
                </button>
                <button
                  type="button"
                  onClick={() => setEfiForm({ ...efiForm, sandbox: false })}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${!efiForm.sandbox ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}
                >
                  Producao
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Client ID *</label>
              <input required value={efiForm.client_id} onChange={(e) => setEfiForm({ ...efiForm, client_id: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Client Secret *</label>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  required
                  value={efiForm.client_secret}
                  onChange={(e) => setEfiForm({ ...efiForm, client_secret: e.target.value })}
                  className={`${inp} pr-10`}
                  placeholder={efiConfig ? '********' : ''}
                />
                <button type="button" onClick={() => setShowSecret(!showSecret)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                  {showSecret ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Chave PIX</label>
              <input value={efiForm.pix_key} onChange={(e) => setEfiForm({ ...efiForm, pix_key: e.target.value })} placeholder="CPF, CNPJ, e-mail, telefone ou EVP" className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Certificado .p12</label>
              <input ref={fileRef} type="file" accept=".p12" onChange={(e) => setCertFile(e.target.files?.[0] || null)} className="text-sm" />
              {!!efiConfig?.pix_cert_path && !certFile && (
                <p className="text-xs text-green-600 mt-1">Certificado ja cadastrado</p>
              )}
            </div>
            <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3 text-xs text-blue-700 dark:text-blue-400">
              <p className="font-medium mb-1">URLs de webhook no painel Efi:</p>
              <p>PIX: <code>{apiBase}/webhooks/efi/pix/{providerSlug}</code></p>
              <p>Boleto: <code>{apiBase}/webhooks/efi/boleto/{providerSlug}</code></p>
            </div>
            {renderBillingSection(efiForm, (p) => setEfiForm({ ...efiForm, ...p }))}
            <button type="submit" disabled={saving} className="w-full px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {saving && <Loader2 size={14} className="animate-spin" />}
              Salvar configuracao
            </button>
          </form>
        ) : (
          <form onSubmit={handleAsaasSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">Ambiente</label>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setAsaasForm({ ...asaasForm, sandbox: true })}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${asaasForm.sandbox ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}
                >
                  Sandbox
                </button>
                <button
                  type="button"
                  onClick={() => setAsaasForm({ ...asaasForm, sandbox: false })}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${!asaasForm.sandbox ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}
                >
                  Producao
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">API Key *</label>
              <div className="relative">
                <input
                  type={showAsaasKey ? 'text' : 'password'}
                  required
                  value={asaasForm.api_key}
                  onChange={(e) => setAsaasForm({ ...asaasForm, api_key: e.target.value })}
                  className={`${inp} pr-10`}
                  placeholder={String(asaasConfig?.api_key_preview || '')}
                />
                <button type="button" onClick={() => setShowAsaasKey(!showAsaasKey)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                  {showAsaasKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {!!asaasConfig?.api_key_preview && (
                <p className="text-xs text-gray-500 mt-1">Chave atual: {String(asaasConfig.api_key_preview)}</p>
              )}
            </div>
            <p className="text-xs text-gray-500">
              Obtenha sua API Key em: app.asaas.com - Minha Conta - Integracoes
            </p>
            <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3 text-xs text-blue-700 dark:text-blue-400">
              <p className="font-medium mb-1">URL do Webhook no painel Asaas:</p>
              <p><code>{asaasWebhookUrl}</code></p>
              <p className="mt-1">Eventos: PAYMENT_RECEIVED e PAYMENT_CONFIRMED</p>
            </div>
            {renderBillingSection(asaasForm, (p) => setAsaasForm({ ...asaasForm, ...p }))}
            <button type="submit" disabled={saving} className="w-full px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {saving && <Loader2 size={14} className="animate-spin" />}
              Salvar configuracao
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
