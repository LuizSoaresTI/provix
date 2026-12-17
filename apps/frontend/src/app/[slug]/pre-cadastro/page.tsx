'use client';

import { BrandLogo } from '@/components/layout/BrandLogo';
import { FormEvent, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  IoArrowForwardOutline,
  IoChatbubbleOutline,
  IoCheckmarkCircleOutline,
  IoDocumentTextOutline,
  IoLocationOutline,
  IoLockClosedOutline,
  IoLogoWhatsapp,
  IoPersonOutline,
  IoSyncOutline,
  IoWifiOutline,
} from 'react-icons/io5';
import {
  ADDRESS_ZONE_OPTIONS,
  PERSON_TYPE_OPTIONS,
  fieldsFromViaCep,
  formatCepInput,
  inferPersonTypeFromDocument,
  isPessoaJuridica,
  type AddressZone,
  type PersonType,
} from '@/lib/client-dici';
import MapLocationPicker from '@/components/common/MapLocationPicker';
import { buildMapAddressQuery } from '@/lib/map-address-query';
import {
  getPreRegistrationOptions,
  getPreRegistrationProvider,
  locatePreRegistrationAddress,
  preRegistrationError,
  preRegistrationLogoUrl,
  submitPreRegistration,
  type PreRegistrationOptions,
  type PreRegistrationSubmitResult,
} from '@/lib/pre-registration-api';
import { formatCpfCnpj } from '@/lib/portal-utils';

type FormState = {
  name: string;
  cpfCnpj: string;
  personType: PersonType;
  inscricaoEstadual: string;
  rg: string;
  email: string;
  phone: string;
  whatsapp: string;
  birthDate: string;
  addressStreet: string;
  addressNumber: string;
  addressComplement: string;
  addressNeighborhood: string;
  addressCity: string;
  addressState: string;
  addressIbgeCode: string;
  addressZone: AddressZone;
  addressZip: string;
  addressLat: number | null;
  addressLng: number | null;
  notes: string;
  servicePlanId: string;
  dueDay: string;
};

const emptyForm: FormState = {
  name: '',
  cpfCnpj: '',
  personType: '',
  inscricaoEstadual: '',
  rg: '',
  email: '',
  phone: '',
  whatsapp: '',
  birthDate: '',
  addressStreet: '',
  addressNumber: '',
  addressComplement: '',
  addressNeighborhood: '',
  addressCity: '',
  addressState: '',
  addressIbgeCode: '',
  addressZone: '',
  addressZip: '',
  addressLat: null,
  addressLng: null,
  notes: '',
  servicePlanId: '',
  dueDay: '',
};

function formatPhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export default function PreCadastroPublicoPage() {
  const { slug } = useParams<{ slug: string }>();
  const [providerName, setProviderName] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [providerError, setProviderError] = useState('');
  const [form, setForm] = useState<FormState>(emptyForm);
  const [loading, setLoading] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<PreRegistrationSubmitResult | null>(null);
  const [coverage, setCoverage] = useState<PreRegistrationOptions | null>(null);
  const [coverageLoading, setCoverageLoading] = useState(false);

  useEffect(() => {
    if (!slug) return;
    document.title = 'Pré-cadastro';
    getPreRegistrationProvider(slug)
      .then((provider) => {
        const name = provider.trade_name || provider.company_name || slug;
        setProviderName(name);
        setLogoUrl(preRegistrationLogoUrl(provider.logo_url));
        document.title = `Pré-cadastro — ${name}`;
      })
      .catch(() => setProviderError('Provedor não encontrado'));
  }, [slug]);

  useEffect(() => {
    const zip = form.addressZip.replace(/\D/g, '');
    if (!slug || zip.length !== 8 || !form.addressStreet.trim() || !form.addressCity.trim()) {
      setCoverage(null);
      setCoverageLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setCoverageLoading(true);
      getPreRegistrationOptions(slug, form.addressCity.trim())
        .then((options) => {
          setCoverage(options);
          setForm((current) => {
            const planOk = options.plans.some((plan) => String(plan.id) === current.servicePlanId);
            const dueOk = options.dueDays.some((day) => String(day) === current.dueDay);
            return {
              ...current,
              servicePlanId: options.served && planOk ? current.servicePlanId : '',
              dueDay:
                options.served && dueOk
                  ? current.dueDay
                  : options.served && options.dueDays.includes(10)
                    ? '10'
                    : options.served
                      ? String(options.dueDays[0] || '')
                      : '',
            };
          });
        })
        .catch(() => setCoverage(null))
        .finally(() => setCoverageLoading(false));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [slug, form.addressZip, form.addressStreet, form.addressCity]);

  const set = (key: Exclude<keyof FormState, 'addressLat' | 'addressLng'>, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleCepSearch = async () => {
    const cep = form.addressZip.replace(/\D/g, '');
    if (cep.length !== 8) return;
    setCepLoading(true);
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const data = await response.json();
      if (!data.erro) {
        setForm((current) => ({ ...current, ...fieldsFromViaCep(data) }));
      }
    } catch {
      /* a busca de CEP é opcional */
    } finally {
      setCepLoading(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const digits = form.cpfCnpj.replace(/\D/g, '');
    if (form.name.trim().length < 3) {
      setError('Preencha o nome completo.');
      return;
    }
    if (digits.length !== 11 && digits.length !== 14) {
      setError('Informe um CPF ou CNPJ válido.');
      return;
    }
    if (!form.addressZip.trim() || !form.addressStreet.trim() || !form.addressCity.trim()) {
      setError('Preencha o CEP, a rua e a cidade.');
      return;
    }
    if (coverage && !coverage.served) {
      setError(coverage.message || `Infelizmente não atendemos a ${form.addressCity.trim()}.`);
      return;
    }
    if (!form.servicePlanId || !form.dueDay) {
      setError('Escolha o plano e o dia de vencimento.');
      return;
    }
    setLoading(true);
    try {
      const result = await submitPreRegistration(slug, {
        name: form.name.trim(),
        cpfCnpj: digits,
        personType: form.personType || undefined,
        rg: form.rg || undefined,
        inscricaoEstadual: isPessoaJuridica(form.personType, form.cpfCnpj)
          ? form.inscricaoEstadual || undefined
          : undefined,
        email: form.email || undefined,
        phone: form.phone || undefined,
        whatsapp: form.whatsapp || undefined,
        birthDate: form.birthDate || undefined,
        addressStreet: form.addressStreet || undefined,
        addressNumber: form.addressNumber || undefined,
        addressComplement: form.addressComplement || undefined,
        addressNeighborhood: form.addressNeighborhood || undefined,
        addressCity: form.addressCity || undefined,
        addressState: form.addressState || undefined,
        addressIbgeCode: form.addressIbgeCode || undefined,
        addressZone: form.addressZone || undefined,
        addressZip: form.addressZip || undefined,
        addressLat: form.addressLat ?? undefined,
        addressLng: form.addressLng ?? undefined,
        notes: form.notes.trim() || undefined,
        servicePlanId: Number(form.servicePlanId),
        dueDay: Number(form.dueDay),
      });
      setSent(result);
    } catch (err) {
      setError(preRegistrationError(err, 'Não foi possível enviar o pré-cadastro.'));
    } finally {
      setLoading(false);
    }
  };

  const inp =
    'h-[34px] w-full rounded-lg border border-black/[0.09] bg-white px-3 text-[12px] text-gray-900 placeholder:text-gray-400 outline-none transition-colors focus:border-[#111215] focus:ring-2 focus:ring-black/[0.05]';
  const lbl = 'mb-1 block text-[11px] font-semibold text-gray-700';
  const sectionCard = 'rounded-xl border border-black/[0.07] bg-white p-3.5 sm:p-4 space-y-2.5';

  return (
    <div className="min-h-screen bg-[#F5F6F8] px-4 py-4 text-gray-900 sm:py-6">
      <div className="mx-auto w-full max-w-[660px] rounded-[20px] border border-black/[0.06] bg-white px-5 py-5 shadow-[0_6px_24px_rgba(17,18,21,0.04)] sm:px-6 sm:py-6">
        {/* Cabeçalho do Provedor */}
        <div className="mb-4 text-center">
          <BrandLogo src={logoUrl} name={providerName || slug} className="mx-auto mb-2 h-11 w-full max-w-[180px] object-contain" />
          <h1 className="text-[17px] font-bold tracking-tight text-gray-900">Pré-cadastro</h1>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            {providerName || slug}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-[12px] leading-snug text-gray-500">
            Preencha seus dados para solicitar o cadastro. Um atendente vai conferir e aprovar para
            agendar sua instalação.
          </p>
          <div className="mt-2 inline-flex items-center rounded-full border border-black/[0.06] bg-[#F5F6F8] px-2.5 py-0.5 text-[10px] font-medium text-gray-500">
            Passo Único • Formulário de Adesão
          </div>
        </div>

        {providerError ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-6 text-center text-sm font-medium text-rose-700">
            {providerError}
          </div>
        ) : sent ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-7 text-center">
            <IoCheckmarkCircleOutline size={36} className="mx-auto mb-2 text-emerald-600" />
            <p className="text-base font-bold text-emerald-900">Pré-cadastro enviado com sucesso!</p>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-emerald-800/80">
              Guarde o acesso da Central do Assinante abaixo. Ele passa a funcionar assim que um
              atendente aprovar seu cadastro.
            </p>
            <div className="mx-auto mt-5 max-w-md space-y-2 rounded-xl border border-emerald-200/70 bg-white px-4 py-3.5 text-left text-xs text-gray-800 shadow-sm">
              <p className="break-all">
                <span className="font-semibold text-gray-500">Central:</span>{' '}
                <span className="font-mono font-medium">
                  {typeof window !== 'undefined'
                    ? `${window.location.origin}${sent.centralPath}`
                    : sent.centralPath}
                </span>
              </p>
              <p>
                <span className="font-semibold text-gray-500">Usuário:</span>{' '}
                <span className="font-mono font-semibold text-gray-900">{sent.username}</span>
              </p>
              <p>
                <span className="font-semibold text-gray-500">Senha:</span>{' '}
                <span className="font-mono font-semibold text-gray-900">{sent.portalPassword}</span>
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {/* Seção 1: Dados Pessoais */}
            <section className={sectionCard}>
              <h2 className="flex items-center gap-1.5 text-[12.5px] font-bold text-gray-900">
                <IoPersonOutline size={14} className="text-gray-700" />
                <span>Dados Pessoais</span>
              </h2>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className={lbl}>Nome completo *</label>
                  <input
                    required
                    minLength={3}
                    value={form.name}
                    onChange={(e) => set('name', e.target.value)}
                    placeholder="Digite seu nome completo"
                    className={`${inp} uppercase`}
                  />
                </div>

                <div>
                  <label className={lbl}>CPF/CNPJ *</label>
                  <input
                    required
                    value={form.cpfCnpj}
                    onChange={(e) => {
                      const cpfCnpj = formatCpfCnpj(e.target.value);
                      setForm((current) => {
                        const next = { ...current, cpfCnpj };
                        if (current.personType !== 'uso_proprio') {
                          next.personType = inferPersonTypeFromDocument(cpfCnpj);
                        }
                        if (!isPessoaJuridica(next.personType, cpfCnpj)) next.inscricaoEstadual = '';
                        return next;
                      });
                    }}
                    placeholder="000.000.000-00 ou 00.000.000/0000-00"
                    className={inp}
                    inputMode="numeric"
                  />
                </div>

                <div>
                  <label className={lbl}>Tipo de pessoa</label>
                  <select
                    value={form.personType}
                    onChange={(e) => {
                      const personType = e.target.value as PersonType;
                      setForm((current) => ({
                        ...current,
                        personType,
                        inscricaoEstadual: isPessoaJuridica(personType, current.cpfCnpj)
                          ? current.inscricaoEstadual
                          : '',
                      }));
                    }}
                    className={inp}
                  >
                    <option value="">Pessoa Física / Jurídica</option>
                    {PERSON_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                {isPessoaJuridica(form.personType, form.cpfCnpj) && (
                  <div className="sm:col-span-2">
                    <label className={lbl}>Inscrição Estadual</label>
                    <input
                      value={form.inscricaoEstadual}
                      onChange={(e) =>
                        set('inscricaoEstadual', e.target.value.replace(/\D/g, '').slice(0, 14))
                      }
                      className={inp}
                      inputMode="numeric"
                      placeholder="Somente números"
                    />
                  </div>
                )}

                <div>
                  <label className={lbl}>RG</label>
                  <input
                    value={form.rg}
                    onChange={(e) => set('rg', e.target.value)}
                    maxLength={30}
                    placeholder="Digite seu RG"
                    className={inp}
                  />
                </div>

                <div>
                  <label className={lbl}>Data de nascimento</label>
                  <input
                    type="date"
                    value={form.birthDate}
                    onChange={(e) => set('birthDate', e.target.value)}
                    className={inp}
                  />
                </div>
              </div>
            </section>

            {/* Seção 2: Contato */}
            <section className={sectionCard}>
              <h2 className="flex items-center gap-1.5 text-[12.5px] font-bold text-gray-900">
                <IoChatbubbleOutline size={14} className="text-gray-700" />
                <span>Contato</span>
              </h2>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label className={lbl}>E-mail</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => set('email', e.target.value)}
                    placeholder="exemplo@email.com"
                    className={inp}
                  />
                </div>

                <div>
                  <label className={lbl}>Telefone</label>
                  <input
                    value={form.phone}
                    onChange={(e) => set('phone', formatPhoneInput(e.target.value))}
                    maxLength={20}
                    placeholder="(00) 00000-0000"
                    inputMode="tel"
                    className={inp}
                  />
                </div>

                <div>
                  <label className={lbl}>WhatsApp</label>
                  <div className="relative">
                    <input
                      value={form.whatsapp}
                      onChange={(e) => set('whatsapp', formatPhoneInput(e.target.value))}
                      maxLength={20}
                      placeholder="(00) 00000-0000"
                      inputMode="tel"
                      className={`${inp} pr-9`}
                    />
                    <IoLogoWhatsapp
                      size={16}
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-emerald-500"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Seção 3: Endereço de Instalação */}
            <section className={sectionCard}>
              <h2 className="flex items-center gap-1.5 text-[12.5px] font-bold text-gray-900">
                <IoLocationOutline size={14} className="text-gray-700" />
                <span>Endereço de Instalação</span>
              </h2>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className={lbl}>CEP *</label>
                  <div className="flex gap-1.5">
                    <input
                      value={form.addressZip}
                      onChange={(e) => set('addressZip', formatCepInput(e.target.value))}
                      inputMode="numeric"
                      maxLength={9}
                      placeholder="00000-000"
                      className={inp}
                    />
                    <button
                      type="button"
                      onClick={handleCepSearch}
                      disabled={cepLoading}
                      className="h-[34px] flex-shrink-0 rounded-lg bg-[#111215] px-3 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50"
                    >
                      {cepLoading ? '...' : 'Buscar'}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-6">
                  <label className={lbl}>Rua *</label>
                  <input
                    value={form.addressStreet}
                    onChange={(e) => set('addressStreet', e.target.value)}
                    placeholder="Digite o nome da rua"
                    className={`${inp} uppercase`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className={lbl}>Número</label>
                  <input
                    value={form.addressNumber}
                    onChange={(e) => set('addressNumber', e.target.value)}
                    placeholder="Nº"
                    className={`${inp} uppercase`}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className={lbl}>Complemento</label>
                  <input
                    value={form.addressComplement}
                    onChange={(e) => set('addressComplement', e.target.value)}
                    placeholder="Apto, bloco, etc."
                    className={`${inp} uppercase`}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className={lbl}>Bairro</label>
                  <input
                    value={form.addressNeighborhood}
                    onChange={(e) => set('addressNeighborhood', e.target.value)}
                    placeholder="Bairro"
                    className={`${inp} uppercase`}
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className={lbl}>Cidade *</label>
                  <input
                    value={form.addressCity}
                    onChange={(e) => set('addressCity', e.target.value)}
                    placeholder="Cidade"
                    className={`${inp} uppercase`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className={lbl}>Estado *</label>
                  <input
                    value={form.addressState}
                    onChange={(e) => set('addressState', e.target.value)}
                    maxLength={2}
                    placeholder="UF"
                    className={`${inp} uppercase`}
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className={lbl}>Código IBGE</label>
                  <input
                    value={form.addressIbgeCode}
                    readOnly
                    placeholder="Preenchido automaticamente"
                    className={`${inp} bg-[#F9FAFB] text-gray-500`}
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className={lbl}>Zona</label>
                  <select
                    value={form.addressZone}
                    onChange={(e) => set('addressZone', e.target.value)}
                    className={inp}
                  >
                    <option value="">Selecione a zona (Urbana / Rural)</option>
                    {ADDRESS_ZONE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Localização no mapa dentro da seção de Endereço */}
              <div className="pt-1">
                <MapLocationPicker
                  addressQuery={buildMapAddressQuery({
                    street: form.addressStreet,
                    number: form.addressNumber,
                    neighborhood: form.addressNeighborhood,
                    city: form.addressCity,
                    state: form.addressState,
                  })}
                  initialLat={form.addressLat ?? undefined}
                  initialLng={form.addressLng ?? undefined}
                  embedded
                  searchAddress={(query) => locatePreRegistrationAddress(slug, query)}
                  onChange={(lat, lng) =>
                    setForm((current) => ({ ...current, addressLat: lat, addressLng: lng }))
                  }
                />
              </div>
            </section>

            {/* Plano & Vencimento (aparece automaticamente após validar a cidade) */}
            {(coverageLoading || coverage) && (
              <section className={sectionCard}>
                <h2 className="flex items-center gap-2 text-[13.5px] font-bold text-gray-900">
                  <IoWifiOutline size={15} className="text-gray-700" />
                  <span>Plano e Vencimento</span>
                </h2>

                {coverageLoading && (
                  <p className="flex items-center gap-2 text-xs text-gray-500">
                    <IoSyncOutline size={14} className="animate-spin" />
                    Conferindo disponibilidade na cidade...
                  </p>
                )}

                {coverage && !coverage.served && coverage.message && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    {coverage.message}
                  </p>
                )}

                {coverage?.served && (
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className={lbl}>Plano *</label>
                      <select
                        required
                        value={form.servicePlanId}
                        onChange={(e) => set('servicePlanId', e.target.value)}
                        className={inp}
                      >
                        <option value="">Selecione o plano...</option>
                        {coverage.plans.map((plan) => (
                          <option key={plan.id} value={plan.id}>
                            {plan.name} — R$ {Number(plan.price).toFixed(2).replace('.', ',')}
                            {plan.download_mbps ? ` — ${plan.download_mbps} mega` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={lbl}>Dia de vencimento *</label>
                      <select
                        required
                        value={form.dueDay}
                        onChange={(e) => set('dueDay', e.target.value)}
                        className={inp}
                      >
                        <option value="">Selecione o vencimento...</option>
                        {coverage.dueDays.map((day) => (
                          <option key={day} value={day}>
                            Dia {day}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Seção 4: Informações Adicionais */}
            <section className={sectionCard}>
              <h2 className="flex items-center gap-1.5 text-[12.5px] font-bold text-gray-900">
                <IoDocumentTextOutline size={14} className="text-gray-700" />
                <span>Informações Adicionais</span>
              </h2>

              <div>
                <label className={lbl}>Observações</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  maxLength={2000}
                  rows={1}
                  placeholder="Ex.: cadastro pelo app do cliente, programa indique e ganhe, indicação, observações de instalação, etc."
                  className="min-h-[34px] w-full resize-y rounded-lg border border-black/[0.09] bg-white px-3 py-1.5 text-[12px] text-gray-900 placeholder:text-gray-400 outline-none transition-colors focus:border-[#111215] focus:ring-2 focus:ring-black/[0.05]"
                />
              </div>
            </section>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || coverageLoading || !!(coverage && !coverage.served)}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E11D48] px-4 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#BE123C] disabled:opacity-50"
            >
              {loading ? (
                <IoSyncOutline size={15} className="animate-spin" />
              ) : null}
              <span>{loading ? 'Enviando pré-cadastro...' : 'Enviar pré-cadastro'}</span>
              {!loading && <IoArrowForwardOutline size={14} />}
            </button>
          </form>
        )}

        {/* Rodapé de segurança */}
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5 text-center text-[10.5px] text-gray-400">
          <IoLockClosedOutline size={12} />
          <span>Seus dados estão seguros e protegidos pela LGPD.</span>
          <span>•</span>
          <BrandLogo className="h-auto w-12" />
        </div>
      </div>
    </div>
  );
}
