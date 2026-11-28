'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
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

export default function PreCadastroPublicoPage() {
  const { slug } = useParams<{ slug: string }>();
  const [providerName, setProviderName] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [providerError, setProviderError] = useState('');
  const [form, setForm] = useState<FormState>(emptyForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<PreRegistrationSubmitResult | null>(null);
  const [coverage, setCoverage] = useState<PreRegistrationOptions | null>(null);
  const [coverageLoading, setCoverageLoading] = useState(false);

  useEffect(() => {
    if (!slug) return;
    document.title = 'Pre-cadastro';
    getPreRegistrationProvider(slug)
      .then((provider) => {
        const name = provider.trade_name || provider.company_name || slug;
        setProviderName(name);
        setLogoUrl(preRegistrationLogoUrl(provider.logo_url));
        document.title = `Pre-cadastro — ${name}`;
      })
      .catch(() => setProviderError('Provedor nao encontrado'));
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
              dueDay: options.served && dueOk ? current.dueDay : (options.served && options.dueDays.includes(10) ? '10' : options.served ? String(options.dueDays[0] || '') : ''),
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
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const data = await response.json();
      if (!data.erro) {
        setForm((current) => ({ ...current, ...fieldsFromViaCep(data) }));
      }
    } catch {
      /* a busca de CEP e opcional */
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
      setError('Informe um CPF ou CNPJ valido.');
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
      setError(preRegistrationError(err, 'Nao foi possivel enviar o pre-cadastro.'));
    } finally {
      setLoading(false);
    }
  };

  const inp = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#DC2626]';

  return (
    <div className="min-h-screen bg-gray-100 px-4 py-8 text-gray-900">
      <div className="mx-auto w-full max-w-3xl rounded-2xl bg-white p-6 shadow-sm">
        <div className="mb-6 text-center">
          {logoUrl ? (
            <img src={logoUrl} alt={providerName || slug} className="mx-auto mb-4 h-20 w-auto max-w-[220px] object-contain" />
          ) : (
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-xl bg-[#DC2626] text-2xl font-bold text-white">
              {(providerName || slug || 'P').slice(0, 1).toUpperCase()}
            </div>
          )}
          <h1 className="text-xl font-semibold">Pre-cadastro</h1>
          <p className="mt-1 text-sm uppercase tracking-wide text-gray-500">{providerName || slug}</p>
          <p className="mx-auto mt-3 max-w-md text-sm text-gray-500">
            Preencha seus dados. Um atendente vai conferir e aprovar o cadastro.
          </p>
        </div>

        {providerError ? (
          <p className="text-center text-sm text-[#DC2626]">{providerError}</p>
        ) : sent ? (
          <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-6 text-center">
            <p className="text-base font-medium text-green-800">Pre-cadastro enviado</p>
            <p className="mt-2 text-sm text-green-700">
              Guarde o acesso da central. Ele passa a funcionar quando o atendente aprovar.
            </p>
            <div className="mx-auto mt-4 max-w-md rounded-lg bg-white px-4 py-3 text-left text-sm text-gray-800">
              <p><span className="font-medium">Central:</span> {typeof window !== 'undefined' ? `${window.location.origin}${sent.centralPath}` : sent.centralPath}</p>
              <p className="mt-2"><span className="font-medium">Usuario:</span> {sent.username}</p>
              <p className="mt-2"><span className="font-medium">Senha:</span> {sent.portalPassword}</p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="mb-1 block text-sm font-medium">Nome completo *</label>
                <input required minLength={3} value={form.name} onChange={(e) => set('name', e.target.value)} className={`${inp} uppercase`} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">CPF/CNPJ *</label>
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
                  className={inp}
                  inputMode="numeric"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Tipo de pessoa</label>
                <select
                  value={form.personType}
                  onChange={(e) => {
                    const personType = e.target.value as PersonType;
                    setForm((current) => ({
                      ...current,
                      personType,
                      inscricaoEstadual: isPessoaJuridica(personType, current.cpfCnpj) ? current.inscricaoEstadual : '',
                    }));
                  }}
                  className={inp}
                >
                  <option value="">Selecione...</option>
                  {PERSON_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              {isPessoaJuridica(form.personType, form.cpfCnpj) && (
                <div>
                  <label className="mb-1 block text-sm font-medium">Inscricao Estadual</label>
                  <input
                    value={form.inscricaoEstadual}
                    onChange={(e) => set('inscricaoEstadual', e.target.value.replace(/\D/g, '').slice(0, 14))}
                    className={inp}
                    inputMode="numeric"
                    placeholder="Somente numeros"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-sm font-medium">RG</label>
                <input value={form.rg} onChange={(e) => set('rg', e.target.value)} maxLength={30} className={inp} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Data nascimento</label>
                <input type="date" value={form.birthDate} onChange={(e) => set('birthDate', e.target.value)} className={inp} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">E-mail</label>
                <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className={inp} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Telefone</label>
                <input value={form.phone} onChange={(e) => set('phone', e.target.value)} maxLength={20} className={inp} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">WhatsApp</label>
                <input value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} maxLength={20} className={inp} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-sm font-medium">CEP *</label>
                <div className="flex gap-1">
                  <input
                    value={form.addressZip}
                    onChange={(e) => set('addressZip', formatCepInput(e.target.value))}
                    inputMode="numeric"
                    maxLength={9}
                    placeholder="00000-000"
                    className={inp}
                  />
                  <button type="button" onClick={handleCepSearch} className="rounded bg-gray-200 px-2 py-1 text-xs">Buscar</button>
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-sm font-medium">Rua *</label>
                <input value={form.addressStreet} onChange={(e) => set('addressStreet', e.target.value)} className={`${inp} uppercase`} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Numero</label>
                <input value={form.addressNumber} onChange={(e) => set('addressNumber', e.target.value)} className={`${inp} uppercase`} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Complemento</label>
                <input value={form.addressComplement} onChange={(e) => set('addressComplement', e.target.value)} className={`${inp} uppercase`} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Bairro</label>
                <input value={form.addressNeighborhood} onChange={(e) => set('addressNeighborhood', e.target.value)} className={`${inp} uppercase`} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Cidade *</label>
                <input value={form.addressCity} onChange={(e) => set('addressCity', e.target.value)} className={`${inp} uppercase`} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Estado</label>
                <input value={form.addressState} onChange={(e) => set('addressState', e.target.value)} maxLength={2} className={`${inp} uppercase`} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Codigo IBGE</label>
                <input value={form.addressIbgeCode} readOnly placeholder="Preenchido pela busca de CEP" className={`${inp} bg-gray-50`} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Zona</label>
                <select value={form.addressZone} onChange={(e) => set('addressZone', e.target.value)} className={inp}>
                  <option value="">Selecione...</option>
                  {ADDRESS_ZONE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4">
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
                onChange={(lat, lng) => setForm((current) => ({ ...current, addressLat: lat, addressLng: lng }))}
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Observacao</label>
              <textarea
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Ex.: cadastro pelo app do cliente, programa de indique e ganhe, indicacao de fulano de tal, 50,00 reais"
                className={inp}
              />
            </div>

            {coverageLoading && <p className="text-sm text-gray-500">Conferindo a cidade...</p>}
            {coverage && !coverage.served && coverage.message && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-[#DC2626]">{coverage.message}</p>
            )}
            {coverage?.served && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium">Plano *</label>
                  <select required value={form.servicePlanId} onChange={(e) => set('servicePlanId', e.target.value)} className={inp}>
                    <option value="">Selecione...</option>
                    {coverage.plans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name} — R$ {Number(plan.price).toFixed(2).replace('.', ',')}
                        {plan.download_mbps ? ` — ${plan.download_mbps} mega` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Vencimento *</label>
                  <select required value={form.dueDay} onChange={(e) => set('dueDay', e.target.value)} className={inp}>
                    <option value="">Selecione...</option>
                    {coverage.dueDays.map((day) => (
                      <option key={day} value={day}>Dia {day}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {error && <p className="text-sm text-[#DC2626]">{error}</p>}

            <button
              type="submit"
              disabled={loading || coverageLoading || !!(coverage && !coverage.served)}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : null}
              {loading ? 'Enviando...' : 'Enviar pre-cadastro'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
