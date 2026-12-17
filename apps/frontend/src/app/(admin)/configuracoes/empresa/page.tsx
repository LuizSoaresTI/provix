'use client';

import { useEffect, useRef, useState } from 'react';
import { Building2, CalendarDays, FileText, Loader2, MapPin, Shield, ShieldCheck } from 'lucide-react';
import { getCompanySettings, saveCompanySettings, setSignatureModule, type CompanyLogos, uploadSignatureCertificate } from '@/lib/api';
import { CompanyLogosPanel } from './CompanyLogosPanel';
import { useToast } from '@/components/ui/Toast';
import { signatureError } from '@/lib/contract-signature-api';
import { useAuth } from '@/hooks/useAuth';
import { DEFAULT_DUE_DAYS, MAX_DUE_DAY, normalizeDueDays } from '@/hooks/useAllowedDueDays';

const ALL_DUE_DAYS = Array.from({ length: MAX_DUE_DAY }, (_, i) => i + 1);

export default function EmpresaConfigPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const [fetching, setFetching] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [initialLogos, setInitialLogos] = useState<CompanyLogos>({});
  const [status, setStatus] = useState('');
  const certRef = useRef<HTMLInputElement>(null);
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
        setStatus(d.status);
        setInitialLogos({ logo_url: d.logo_url, logo_collapsed_url: d.logo_collapsed_url, logo_print_url: d.logo_print_url });
        setDueDays(normalizeDueDays(d.allowed_due_days));
        setModuleEnabled(Boolean(d.signature_module_enabled));
        setCertificate(d.signature_certificate || null);
      })
      .catch(() => setLoadFailed(true))
      .finally(() => setFetching(false));
  }, []);

  const handleCep = async () => {
    const cep = form.zipCode.replace(/\D/g, '');
    if (cep.length !== 8) return toast.error('Informe os oito dígitos do CEP.');
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      if (d.erro) return toast.error('CEP não encontrado.');
      setForm((f) => ({
        ...f,
        street: d.logradouro || '',
        neighborhood: d.bairro || '',
        city: d.localidade || '',
        state: d.uf || '',
      }));
    } catch {
      toast.error('Não foi possível consultar o CEP.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dueDays.length) {
      toast.error('Selecione ao menos um dia de vencimento.');
      return;
    }
    setLoading(true);
    try {
      await saveCompanySettings({ ...form, allowedDueDays: dueDays });
      toast.success('Configurações salvas com sucesso.');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Erro ao salvar');
    }
    setLoading(false);
  };

  const inp = 'mt-1.5 w-full min-w-0 rounded-lg border border-gray-300 bg-gray-50/70 px-3 py-2 text-sm font-normal shadow-sm outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-400/20 dark:border-gray-700 dark:bg-white/5';
  const muted = 'text-xs leading-relaxed text-gray-500 dark:text-gray-400';
  const statusLabel: Record<string, string> = { active: 'Ativo', trial: 'Em teste', suspended: 'Suspenso', cancelled: 'Cancelado' };
  const name = form.tradeName || form.name || user?.provider?.name || 'Empresa';
  const expiry = certificate?.not_after?.slice(0, 10);
  const expired = expiry && expiry < new Date().toISOString().slice(0, 10);
  const validity = expiry ? (expired ? 'Vencido em ' : 'Válido até ') + expiry.split('-').reverse().join('/') : '';
  const badge = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium';
  const green = 'bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-300';
  const neutral = 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300';

  function field(key: keyof typeof form, label: string, wide = false) {
    return (
      <label className={wide ? 'sm:col-span-2' : undefined}>
        {label}{key === 'name' && <span className="text-red-600"> *</span>}
        <input
          className={inp}
          type={key === 'contactEmail' ? 'email' : 'text'}
          data-case={key === 'website' ? 'preserve' : undefined}
          name={key}
          maxLength={key === 'state' ? 2 : undefined}
          required={key === 'name'}
          value={form[key]}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        />
      </label>
    );
  }

  if (fetching) return <Loader2 aria-label="Carregando empresa" className="mx-auto my-12 animate-spin" />;
  if (loadFailed) return <p role="alert" className="provix-card">Não foi possível carregar os dados da empresa. <button className="underline" onClick={() => window.location.reload()}>Tentar novamente</button></p>;

  return (
    <div className="space-y-5 pb-4 text-sm text-[var(--foreground)]">
      <h1 className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
        Configurações <span aria-hidden="true">/</span>
        <span className="font-semibold text-[var(--foreground)]">Dados da Empresa</span>
      </h1>
      <form onSubmit={handleSubmit} className="grid gap-5 xl:grid-cols-2 [&_h2]:mb-5 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2_svg]:h-5 [&_h2_svg]:w-5 [&_section]:min-w-0">
        <section className="provix-card xl:col-span-2">
          <div className="flex flex-wrap items-center gap-4">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-action text-lg font-semibold text-white">
              {name.trim().slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <strong className="break-all text-xl uppercase tracking-tight">{name}</strong>
                {statusLabel[status] && <span className={`${badge} ${status === 'active' ? green : neutral}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{statusLabel[status]}</span>}
              </div>
              <p className="mt-1 break-words text-[13px] text-gray-600 dark:text-gray-300">
                {[form.name, form.cnpj && `CNPJ ${form.cnpj}`, [form.city, form.state].filter(Boolean).join(' - ')].filter(Boolean).join('  •  ')}
              </p>
            </div>
            <button className="btn-primary w-full justify-center disabled:opacity-50 sm:w-auto" disabled={loading} type="submit">
              {loading && <Loader2 size={15} className="animate-spin" />} Salvar configurações
            </button>
          </div>
          <dl className="mt-5 grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-2 lg:grid-cols-4 [&_dt]:mb-1 [&_dt]:text-xs [&_dt]:text-gray-500 dark:[&_dt]:text-gray-400">
            <div><dt>Dias de vencimento</dt><dd>{dueDays.length} de {MAX_DUE_DAY} dias</dd></div>
            <div>
              <dt>Assinatura eletrônica</dt>
              <dd className={`${badge} ${moduleEnabled && !expired ? green : neutral}`}>
                {expired ? 'Certificado vencido' : moduleEnabled ? 'Ativa' : 'Inativa'}
                {moduleEnabled && expiry && !expired && ` · Até ${expiry.split('-').reverse().join('/')}`}
              </dd>
            </div>
            <div><dt>Contato principal</dt><dd>{form.contactPhone || form.whatsapp || '—'}</dd></div>
            <div><dt>E-mail</dt><dd className="break-all">{form.contactEmail || '—'}</dd></div>
          </dl>
        </section>

        <section className="provix-card">
          <h2><Building2 /> Dados da empresa</h2>
          <div className="grid gap-3.5 font-medium sm:grid-cols-2">
            {field('name', 'Razão social')}
            {field('tradeName', 'Nome fantasia')}
            {field('cnpj', 'CNPJ')}
            {field('contactPhone', 'Telefone')}
            {field('whatsapp', 'WhatsApp')}
            {field('contactEmail', 'E-mail')}
            {field('website', 'Site', true)}
          </div>
        </section>
        <CompanyLogosPanel initial={initialLogos} />

        <section className="provix-card">
          <h2><MapPin /> Endereço</h2>
          <div className="grid gap-3.5 font-medium sm:grid-cols-2">
            <div>
              <label htmlFor="company-cep">CEP</label>
              <div className="flex items-end gap-2">
                <input id="company-cep" className={inp} value={form.zipCode} onChange={(e) => setForm({ ...form, zipCode: e.target.value })} />
                <button type="button" onClick={handleCep} className="rounded-lg bg-action px-4 py-2 text-white hover:bg-action-hover">Buscar</button>
              </div>
            </div>
            {field('number', 'Número')}
            {field('street', 'Rua', true)}
            {field('complement', 'Complemento')}
            {field('neighborhood', 'Bairro')}
            {field('city', 'Cidade')}
            {field('state', 'Estado')}
          </div>
        </section>
        <section className="provix-card">
          <h2><CalendarDays /> Dias de vencimento <span className={`ml-auto ${badge} ${neutral}`}>{dueDays.length} de 31</span></h2>
          <p className="mb-4 text-[13px] text-gray-600 dark:text-gray-300">Marque os dias disponíveis para clientes e contratos. Em meses mais curtos, o vencimento passa para o último dia do mês.</p>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-10">
            {ALL_DUE_DAYS.map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={dueDays.includes(day)}
                onClick={() => toggleDueDay(day)}
                className="h-10 rounded-lg border border-gray-300 font-medium transition-colors hover:border-gray-500 aria-pressed:border-transparent aria-pressed:bg-action aria-pressed:text-white dark:border-gray-700"
              >
                {day}
              </button>
            ))}
          </div>
          <p className={`mt-4 ${muted}`}>{dueDays.length ? `Dias selecionados — ${dueDays.join(', ')}` : 'Selecione ao menos um dia.'}</p>
        </section>

        <section className="provix-card">
          <h2><FileText /> Informações para documentos</h2>
          <div className="grid gap-3.5 font-medium">
            <label>Mensagem no rodapé do boleto
              <textarea rows={3} className={inp} value={form.boletoFooterMessage} onChange={(e) => setForm({ ...form, boletoFooterMessage: e.target.value })} />
            </label>
            {field('boletoAddress', 'Endereço para atendimento presencial')}
            <label>Observação padrão na OS
              <textarea rows={2} className={inp} value={form.osDefaultNote} onChange={(e) => setForm({ ...form, osDefaultNote: e.target.value })} />
            </label>
          </div>
        </section>

        {isAdmin && (
          <section className="provix-card">
            <h2><Shield /> Assinatura eletrônica</h2>
            <p className="mb-4 text-[13px] text-gray-600 dark:text-gray-300">O certificado A1 assina contratos e termos de comodato. A senha salva não é exibida novamente.</p>
            {certificate ? (
              <div className={`mb-4 flex items-center gap-3 rounded-lg border border-current/20 p-3 ${expired ? neutral : green}`}>
                <ShieldCheck className="shrink-0" />
                <div className="break-all"><strong className="font-medium">{certificate.subject || 'Certificado A1'}</strong><p className="text-xs">{validity}</p></div>
              </div>
            ) : <p className={`mb-4 ${muted}`}>Nenhum certificado cadastrado.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="min-w-0">Arquivo A1 (.pfx ou .p12)
                <input ref={certRef} type="file" accept=".pfx,.p12" className={`${inp} file:border-0 file:bg-transparent file:text-current`} onChange={(e) => setCertFile(e.target.files?.[0] || null)} />
              </label>
              <label>Senha do certificado
                <input type="password" value={certPassword} onChange={(e) => setCertPassword(e.target.value)} className={inp} autoComplete="new-password" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-x-4">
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
                    if (certRef.current) certRef.current.value = '';
                    toast.success('Certificado salvo.');
                  } catch (error) {
                    setCertError(signatureError(error, 'Não foi possível salvar o certificado A1.'));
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
                  role="switch"
                  className="h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-gray-300 p-0.5 transition-colors after:block after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform checked:bg-action checked:after:translate-x-4 disabled:opacity-50"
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
                      setModuleEnabled(!enabled);
                      setCertError(signatureError(error, 'Cadastre o certificado A1 e a senha para ativar o módulo de assinatura eletrônica.'));
                    } finally {
                      setCertBusy(false);
                    }
                  }}
                />
                Ativar módulo de assinatura eletrônica
              </label>
            </div>
            {certError && (
                <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{certError}</p>
              )}
          </section>
        )}
      </form>
    </div>
  );
}
