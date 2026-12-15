'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { getCompanySettings, saveCompanySettings, setSignatureModule, uploadCompanyLogo, uploadSignatureCertificate } from '@/lib/api';
import { signatureError } from '@/lib/contract-signature-api';
import { useAuth } from '@/hooks/useAuth';
import { DEFAULT_DUE_DAYS, MAX_DUE_DAY, normalizeDueDays } from '@/hooks/useAllowedDueDays';

const ALL_DUE_DAYS = Array.from({ length: MAX_DUE_DAY }, (_, i) => i + 1);

export default function EmpresaConfigPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState<'logo' | 'print' | null>(null);
  const [fetching, setFetching] = useState(true);
  const logoRef = useRef<HTMLInputElement>(null);
  const printRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    name: '',
    tradeName: '',
    cnpj: '',
    street: '',
    number: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: '',
    zipCode: '',
    contactPhone: '',
    whatsapp: '',
    contactEmail: '',
    website: '',
    boletoFooterMessage: '',
    boletoAddress: '',
    osDefaultNote: '',
  });
  const [logoUrl, setLogoUrl] = useState('');
  const [logoPrintUrl, setLogoPrintUrl] = useState('');
  const [dueDays, setDueDays] = useState<number[]>(DEFAULT_DUE_DAYS);
  const [moduleEnabled, setModuleEnabled] = useState(false);
  const [certificate, setCertificate] = useState<{ subject: string; not_after: string | null } | null>(null);
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certPassword, setCertPassword] = useState('');
  const [certBusy, setCertBusy] = useState(false);
  const [certError, setCertError] = useState('');

  const toggleDueDay = (day: number) =>
    setDueDays((days) =>
      days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b),
    );

  useEffect(() => {
    getCompanySettings()
      .then((r) => {
        const d = r.data;
        setForm({
          name: d.company_name || '',
          tradeName: d.trade_name || '',
          cnpj: d.cnpj || '',
          street: d.street || '',
          number: d.number || '',
          complement: d.complement || '',
          neighborhood: d.neighborhood || '',
          city: d.city || '',
          state: d.state || '',
          zipCode: d.zip_code || '',
          contactPhone: d.phone || '',
          whatsapp: d.whatsapp || '',
          contactEmail: d.email || '',
          website: d.website || '',
          boletoFooterMessage: d.boleto_footer_message || '',
          boletoAddress: d.boleto_address || '',
          osDefaultNote: d.os_default_note || '',
        });
        setLogoUrl(d.logo_url || '');
        setLogoPrintUrl(d.logo_print_url || '');
        setDueDays(normalizeDueDays(d.allowed_due_days));
        setModuleEnabled(Boolean(d.signature_module_enabled));
        setCertificate(d.signature_certificate || null);
      })
      .catch(() => {})
      .finally(() => setFetching(false));
  }, []);

  const handleCep = async () => {
    const cep = form.zipCode.replace(/\D/g, '');
    if (cep.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      if (!d.erro) {
        setForm((f) => ({
          ...f,
          street: d.logradouro || '',
          neighborhood: d.bairro || '',
          city: d.localidade || '',
          state: d.uf || '',
        }));
      }
    } catch {}
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dueDays.length) {
      alert('Selecione ao menos um dia de vencimento.');
      return;
    }
    setLoading(true);
    try {
      await saveCompanySettings({ ...form, allowedDueDays: dueDays });
      alert('Configuracoes salvas com sucesso!');
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao salvar');
    }
    setLoading(false);
  };

  const handleLogoUpload = async (file: File, print: boolean) => {
    setUploading(print ? 'print' : 'logo');
    try {
      const { data } = await uploadCompanyLogo(file, print);
      if (print && data.logo_print_url) setLogoPrintUrl(data.logo_print_url);
      if (!print && data.logo_url) setLogoUrl(data.logo_url);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro no upload');
    }
    setUploading(null);
  };

  const imgSrc = (url: string) =>
    url.startsWith('http') ? url : `${window.location.origin}${url}`;

  const inp =
    'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  if (fetching) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="animate-spin text-[#DC2626]" />
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-2">Configuracoes da Empresa</h1>
      <p className="text-sm text-gray-500 mb-6">
        Dados usados em boleto PIX, comprovantes, ordens de servico e contratos.
      </p>

      <form onSubmit={handleSubmit} className="max-w-3xl space-y-8">
        <section>
          <h2 className="text-sm font-semibold text-[#DC2626] mb-3">Dados da Empresa</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Razao Social *</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Nome Fantasia</label>
              <input value={form.tradeName} onChange={(e) => setForm({ ...form, tradeName: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">CNPJ</label>
              <input value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Telefone</label>
              <input value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">WhatsApp</label>
              <input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">E-mail</label>
              <input type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} className={inp} />
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-[#DC2626] mb-3">Endereco</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">CEP</label>
              <div className="flex gap-1">
                <input value={form.zipCode} onChange={(e) => setForm({ ...form, zipCode: e.target.value })} className={inp} />
                <button type="button" onClick={handleCep} className="px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded text-xs whitespace-nowrap">
                  Buscar
                </button>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium mb-1">Rua</label>
              <input value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Numero</label>
              <input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Complemento</label>
              <input value={form.complement} onChange={(e) => setForm({ ...form, complement: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Bairro</label>
              <input value={form.neighborhood} onChange={(e) => setForm({ ...form, neighborhood: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Cidade</label>
              <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Estado</label>
              <input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} maxLength={2} className={inp} />
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-[#DC2626] mb-1">Dias de vencimento</h2>
          <p className="text-xs text-gray-500 mb-3">
            Marque os dias que aparecem no cadastro de clientes e contratos. Nos meses com menos dias, o vencimento cai no ultimo dia do mes.
          </p>
          <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
            {ALL_DUE_DAYS.map((day) => {
              const active = dueDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDueDay(day)}
                  aria-pressed={active}
                  className={`py-1.5 rounded text-xs font-medium ${active ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-gray-500 mt-2">
            {dueDays.length
              ? `Selecionados: ${dueDays.join(', ')}`
              : 'Nenhum dia selecionado — selecione ao menos um.'}
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-[#DC2626] mb-3">Imagens</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="border border-gray-200 dark:border-gray-700 rounded-xl p-4">
              <label className="block text-sm font-medium mb-2">Logo principal</label>
              {logoUrl && (
                <img src={imgSrc(logoUrl)} alt="Logo" className="h-16 mb-3 object-contain" />
              )}
              <input
                ref={logoRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoUpload(f, false);
                }}
              />
              <button
                type="button"
                onClick={() => logoRef.current?.click()}
                disabled={uploading === 'logo'}
                className="flex items-center gap-2 px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm disabled:opacity-50"
              >
                {uploading === 'logo' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                Enviar logo (PNG, JPG, WEBP — max 2MB)
              </button>
            </div>
            <div className="border border-gray-200 dark:border-gray-700 rounded-xl p-4">
              <label className="block text-sm font-medium mb-2">Logo para impressao (fundo branco)</label>
              {logoPrintUrl && (
                <img src={imgSrc(logoPrintUrl)} alt="Logo impressao" className="h-16 mb-3 object-contain bg-white p-1 rounded" />
              )}
              <input
                ref={printRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoUpload(f, true);
                }}
              />
              <button
                type="button"
                onClick={() => printRef.current?.click()}
                disabled={uploading === 'print'}
                className="flex items-center gap-2 px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm disabled:opacity-50"
              >
                {uploading === 'print' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                Enviar logo impressao
              </button>
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-[#DC2626] mb-3">Informacoes para documentos</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Mensagem no rodape do boleto</label>
              <textarea
                rows={3}
                value={form.boletoFooterMessage}
                onChange={(e) => setForm({ ...form, boletoFooterMessage: e.target.value })}
                className={inp}
                placeholder="Ex: Obrigado pela preferencia. Duvidas: WhatsApp (84) 99999-9999"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Endereco para atendimento presencial</label>
              <input
                value={form.boletoAddress}
                onChange={(e) => setForm({ ...form, boletoAddress: e.target.value })}
                className={inp}
                placeholder="Ex: Rua das Flores, 100 — Centro — Natal/RN"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Observacao padrao na OS</label>
              <textarea
                rows={3}
                value={form.osDefaultNote}
                onChange={(e) => setForm({ ...form, osDefaultNote: e.target.value })}
                className={inp}
              />
            </div>
          </div>
        </section>

        <div className="pt-4 border-t border-gray-200 dark:border-gray-700">
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2"
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            Salvar configuracoes
          </button>
        </div>
      </form>

      {isAdmin && (
        <section className="mt-8 max-w-3xl rounded-xl border border-gray-200 p-4 dark:border-gray-700">
          <h2 className="mb-3 text-sm font-semibold text-[#DC2626]">Assinatura eletronica</h2>
          <p className="mb-4 text-sm text-gray-500">
            O certificado A1 assina o contrato e o termo de comodato. A senha fica gravada e nao volta para a tela.
          </p>
          {certificate ? (
            <p className="mb-3 text-sm text-gray-700 dark:text-gray-200">
              Certificado cadastrado: {certificate.subject || 'A1'}
              {certificate.not_after ? ` — valido ate ${String(certificate.not_after).slice(0, 10).split('-').reverse().join('/')}` : ''}
            </p>
          ) : (
            <p className="mb-3 text-sm text-gray-500">Nenhum certificado A1 cadastrado.</p>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Arquivo A1 (.pfx ou .p12)</label>
              <input type="file" accept=".pfx,.p12" className="text-sm" onChange={(e) => setCertFile(e.target.files?.[0] || null)} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Senha do certificado</label>
              <input type="password" value={certPassword} onChange={(e) => setCertPassword(e.target.value)} className={inp} autoComplete="new-password" />
            </div>
          </div>
          <button
            type="button"
            disabled={certBusy}
            onClick={async () => {
              if (!certFile) {
                setCertError('Envie o arquivo do certificado A1.');
                return;
              }
              setCertBusy(true);
              setCertError('');
              try {
                const response = await uploadSignatureCertificate(certFile, certPassword);
                setCertificate(response.data.signature_certificate || null);
                setModuleEnabled(Boolean(response.data.signature_module_enabled));
                setCertPassword('');
                setCertFile(null);
              } catch (error) {
                setCertError(signatureError(error, 'Nao foi possivel salvar o certificado A1.'));
              } finally {
                setCertBusy(false);
              }
            }}
            className="mt-4 rounded-lg border border-gray-200 px-4 py-2 text-sm disabled:opacity-50 dark:border-gray-700"
          >
            {certBusy ? 'Salvando certificado...' : 'Salvar certificado'}
          </button>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={moduleEnabled}
              disabled={certBusy}
              onChange={async (event) => {
                const enabled = event.target.checked;
                setCertError('');
                setCertBusy(true);
                try {
                  const response = await setSignatureModule(enabled);
                  setModuleEnabled(Boolean(response.data.signature_module_enabled));
                } catch (error) {
                  setModuleEnabled(false);
                  setCertError(signatureError(error, 'Cadastre o certificado A1 e a senha para ativar o modulo de assinatura eletronica.'));
                } finally {
                  setCertBusy(false);
                }
              }}
            />
            Ativa modulo de Assinatura Eletronica
          </label>
          {certError && (
            <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{certError}</p>
          )}
        </section>
      )}
    </div>
  );
}
