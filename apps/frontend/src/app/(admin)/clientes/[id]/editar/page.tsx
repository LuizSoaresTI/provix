'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams, useRouter } from 'next/navigation';
import {
  IoClipboardOutline,
  IoCloseOutline,
  IoLocateOutline,
  IoLocationOutline,
  IoMapOutline,
  IoPersonCircleOutline,
  IoSyncOutline,
} from 'react-icons/io5';
import { getClient, searchGeocode, updateClient } from '@/lib/isp-api';
import { buildMapAddressQuery, parseCoord } from '@/lib/map-address-query';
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
import { maskCpfCnpj } from '@/lib/cnpj-lookup';

const MapOsmCanvas = dynamic(() => import('@/components/common/MapOsmCanvas'), {
  ssr: false,
});

const DEFAULT_CENTER = { lat: -5.79, lng: -35.21 };

type ClientForm = {
  name: string;
  cpfCnpj: string;
  personType: PersonType;
  inscricaoEstadual: string;
  rg: string;
  email: string;
  phone: string;
  whatsapp: string;
  birthDate: string;
  status: string;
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
};

function statusDotColor(status: string): string {
  switch (status) {
    case 'active':
      return 'bg-emerald-500';
    case 'suspended':
      return 'bg-amber-500';
    case 'cancelled':
      return 'bg-rose-500';
    default:
      return 'bg-gray-400';
  }
}

export default function EditarClientePage() {
  const { id } = useParams();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [form, setForm] = useState<ClientForm | null>(null);

  useEffect(() => {
    if (!id) return;
    getClient(id as string)
      .then((r) => {
        const c = r.data;
        setForm({
          name: c.name || '',
          cpfCnpj: c.cpf_cnpj ? maskCpfCnpj(String(c.cpf_cnpj)) : '',
          personType: (c.person_type || '') as PersonType,
          inscricaoEstadual: c.inscricao_estadual || '',
          rg: c.rg || '',
          email: c.email || '',
          phone: c.phone || '',
          whatsapp: c.whatsapp || '',
          birthDate: c.birth_date ? String(c.birth_date).split('T')[0] : '',
          status: c.status || 'active',
          addressStreet: c.address_street || '',
          addressNumber: c.address_number || '',
          addressComplement: c.address_complement || '',
          addressNeighborhood: c.address_neighborhood || '',
          addressCity: c.address_city || '',
          addressState: c.address_state || '',
          addressIbgeCode: c.address_ibge_code || '',
          addressZone: (c.address_zone || '') as AddressZone,
          addressZip: c.address_zip ? formatCepInput(String(c.address_zip)) : '',
          addressLat: parseCoord(c.address_lat) ?? null,
          addressLng: parseCoord(c.address_lng) ?? null,
          notes: c.notes || '',
        });
      })
      .catch(() => {});
  }, [id]);

  const set = (k: Exclude<keyof ClientForm, 'addressLat' | 'addressLng'>, v: string) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  const handleCepSearch = async () => {
    if (!form) return;
    const cep = form.addressZip.replace(/\D/g, '');
    if (cep.length !== 8) return;
    setCepLoading(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      if (!d.erro) {
        setForm((f) =>
          f
            ? {
                ...f,
                ...fieldsFromViaCep(d),
              }
            : f,
        );
      }
    } catch {
      /* ignore */
    } finally {
      setCepLoading(false);
    }
  };

  const handleUseMyLocation = () => {
    if (locating) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setMapError('Este navegador não informa a localização.');
      return;
    }
    if (!window.isSecureContext) {
      setMapError('A localização do aparelho só funciona em página HTTPS.');
      return;
    }
    setLocating(true);
    setMapError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setForm((f) =>
          f
            ? {
                ...f,
                addressLat: position.coords.latitude,
                addressLng: position.coords.longitude,
              }
            : f,
        );
        setLocating(false);
      },
      () => {
        setLocating(false);
        setMapError('Não foi possível obter a localização. Arraste o pino manualmente.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const handleGeocodeAddress = async () => {
    if (!form || geocoding) return;
    const query = buildMapAddressQuery({
      street: form.addressStreet,
      number: form.addressNumber,
      neighborhood: form.addressNeighborhood,
      city: form.addressCity,
      state: form.addressState,
    });
    if (!query.trim()) {
      setMapError('Preencha rua e cidade para localizar no mapa.');
      return;
    }
    setGeocoding(true);
    setMapError(null);
    try {
      const { data } = await searchGeocode(query);
      if (
        data &&
        typeof data.lat === 'number' &&
        typeof data.lng === 'number' &&
        Number.isFinite(data.lat) &&
        Number.isFinite(data.lng)
      ) {
        setForm((f) => (f ? { ...f, addressLat: data.lat, addressLng: data.lng } : f));
      } else {
        setMapError('Endereço não encontrado. Clique ou arraste o pino no mapa.');
      }
    } catch {
      setMapError('Não foi possível localizar o endereço no momento.');
    } finally {
      setGeocoding(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setLoading(true);
    try {
      await updateClient(id as string, {
        ...form,
        personType: form.personType || undefined,
        email: form.email || undefined,
        birthDate: form.birthDate || undefined,
        addressIbgeCode: form.addressIbgeCode || undefined,
        addressZone: form.addressZone || undefined,
        addressLat: form.addressLat ?? undefined,
        addressLng: form.addressLng ?? undefined,
      });
      router.push(`/clientes/${id}`);
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
          : undefined;
      alert(message || 'Erro ao salvar cliente');
      setLoading(false);
    }
  };

  if (!form) {
    return (
      <div className="flex justify-center py-16">
        <IoSyncOutline size={26} className="animate-spin text-gray-400" />
      </div>
    );
  }

  const inp =
    'w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-black/25 disabled:bg-[#F5F6F8] disabled:text-gray-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/35 dark:focus:border-white/25 dark:disabled:bg-white/[0.02]';
  const lbl = 'mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80';

  const hasCoords =
    typeof form.addressLat === 'number' &&
    typeof form.addressLng === 'number' &&
    Number.isFinite(form.addressLat) &&
    Number.isFinite(form.addressLng);

  const mapPos = hasCoords
    ? { lat: form.addressLat as number, lng: form.addressLng as number }
    : DEFAULT_CENTER;

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-white/45"
      >
        <Link href="/clientes" className="transition-colors hover:text-gray-800 dark:hover:text-white">
          Clientes
        </Link>
        <span>/</span>
        <Link
          href={`/clientes/${id}`}
          className="max-w-[200px] truncate transition-colors hover:text-gray-800 dark:hover:text-white"
        >
          {form.name || `#${id}`}
        </Link>
        <span>/</span>
        <span className="font-semibold text-gray-800 dark:text-white">Editar Cliente</span>
      </nav>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Card 1: Dados Cadastrais */}
        <section className="provix-panel !p-6">
          <div className="mb-5 flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-white">
            <IoPersonCircleOutline size={19} className="text-gray-700 dark:text-white/80" />
            <h2>Dados Cadastrais</h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={lbl}>Nome completo *</label>
              <input
                required
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                className={`${inp} uppercase`}
              />
            </div>

            <div>
              <label className={lbl}>CPF/CNPJ</label>
              <input
                inputMode="numeric"
                maxLength={18}
                placeholder="000.000.000-00 ou 00.000.000/0000-00"
                value={form.cpfCnpj}
                onChange={(e) => {
                  const cpfCnpj = maskCpfCnpj(e.target.value);
                  setForm((f) => {
                    if (!f) return f;
                    const next = { ...f, cpfCnpj };
                    if (f.personType !== 'uso_proprio') {
                      next.personType = inferPersonTypeFromDocument(cpfCnpj);
                    }
                    if (!isPessoaJuridica(next.personType, cpfCnpj)) next.inscricaoEstadual = '';
                    return next;
                  });
                }}
                className={inp}
              />
            </div>

            <div>
              <label className={lbl}>Status</label>
              <div className="relative flex items-center">
                <span
                  className={`pointer-events-none absolute left-3.5 h-2 w-2 rounded-full ${statusDotColor(
                    form.status,
                  )}`}
                />
                <select
                  value={form.status}
                  onChange={(e) => set('status', e.target.value)}
                  className={`${inp} pl-8 font-medium`}
                >
                  <option value="active">Ativo</option>
                  <option value="inactive">Inativo</option>
                  <option value="suspended">Suspenso</option>
                  <option value="cancelled">Cancelado</option>
                </select>
              </div>
            </div>

            <div>
              <label className={lbl}>Tipo de pessoa</label>
              <select
                value={form.personType}
                onChange={(e) => {
                  const personType = e.target.value;
                  setForm((f) =>
                    f
                      ? {
                          ...f,
                          personType: personType as ClientForm['personType'],
                          inscricaoEstadual: isPessoaJuridica(personType, f.cpfCnpj)
                            ? f.inscricaoEstadual
                            : '',
                        }
                      : f,
                  );
                }}
                className={inp}
              >
                <option value="">Selecione...</option>
                {PERSON_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={lbl}>RG</label>
              <input
                value={form.rg}
                onChange={(e) => set('rg', e.target.value)}
                placeholder="—"
                className={inp}
                maxLength={30}
              />
            </div>

            <div>
              <label className={lbl}>Data nascimento</label>
              <input
                type="date"
                value={form.birthDate}
                onChange={(e) => set('birthDate', e.target.value)}
                className={inp}
              />
            </div>

            {isPessoaJuridica(form.personType, form.cpfCnpj) && (
              <div>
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
              <label className={lbl}>E-mail</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                className={inp}
              />
            </div>

            <div>
              <label className={lbl}>Telefone</label>
              <input
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                className={inp}
              />
            </div>

            <div>
              <label className={lbl}>WhatsApp</label>
              <input
                value={form.whatsapp}
                onChange={(e) => set('whatsapp', e.target.value)}
                className={inp}
              />
            </div>
          </div>
        </section>

        {/* Card 2: Endereço + Localização no mapa lado a lado */}
        <section className="provix-panel !p-6">
          <div className="mb-5 flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-white">
            <IoLocationOutline size={18} className="text-gray-700 dark:text-white/80" />
            <h2>Endereço</h2>
          </div>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Campos de endereço à esquerda */}
            <div className="space-y-4 lg:col-span-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label className={lbl}>CEP</label>
                  <div className="relative flex items-center">
                    <input
                      value={form.addressZip}
                      onChange={(e) => set('addressZip', formatCepInput(e.target.value))}
                      inputMode="numeric"
                      maxLength={9}
                      placeholder="00000-000"
                      className={`${inp} pr-20`}
                    />
                    <button
                      type="button"
                      onClick={handleCepSearch}
                      disabled={cepLoading}
                      className="absolute right-1.5 rounded-full bg-[#111215] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
                    >
                      {cepLoading ? '...' : 'Buscar'}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-5">
                  <label className={lbl}>Rua</label>
                  <input
                    value={form.addressStreet}
                    onChange={(e) => set('addressStreet', e.target.value)}
                    className={`${inp} uppercase`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className={lbl}>Número</label>
                  <input
                    value={form.addressNumber}
                    onChange={(e) => set('addressNumber', e.target.value)}
                    className={`${inp} uppercase`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={lbl}>Complemento</label>
                  <input
                    value={form.addressComplement}
                    onChange={(e) => set('addressComplement', e.target.value)}
                    className={`${inp} uppercase`}
                  />
                </div>
                <div>
                  <label className={lbl}>Bairro</label>
                  <input
                    value={form.addressNeighborhood}
                    onChange={(e) => set('addressNeighborhood', e.target.value)}
                    className={`${inp} uppercase`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={lbl}>Cidade</label>
                  <input
                    value={form.addressCity}
                    onChange={(e) => set('addressCity', e.target.value)}
                    className={`${inp} uppercase`}
                  />
                </div>
                <div>
                  <label className={lbl}>Estado</label>
                  <input
                    value={form.addressState}
                    onChange={(e) => set('addressState', e.target.value)}
                    maxLength={2}
                    className={`${inp} uppercase`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={lbl}>Código IBGE</label>
                  <input
                    value={form.addressIbgeCode}
                    readOnly
                    placeholder="Preenchido pela busca de CEP"
                    className={`${inp} !bg-[#F5F6F8] text-gray-500 dark:!bg-white/[0.03] dark:text-white/50`}
                  />
                </div>
                <div>
                  <label className={lbl}>Zona</label>
                  <select
                    value={form.addressZone}
                    onChange={(e) => set('addressZone', e.target.value)}
                    className={inp}
                  >
                    <option value="">Selecione...</option>
                    {ADDRESS_ZONE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Mapa interativo à direita */}
            <div className="lg:col-span-6">
              <label className={lbl}>Localização no mapa</label>

              <div className="relative overflow-hidden rounded-2xl border border-black/[0.08] dark:border-white/10">
                <MapOsmCanvas
                  height="236px"
                  center={mapPos}
                  marker={mapPos}
                  markerDraggable
                  onMarkerDragEnd={(lat, lng) => {
                    setMapError(null);
                    setForm((f) => (f ? { ...f, addressLat: lat, addressLng: lng } : f));
                  }}
                />

                <div className="pointer-events-none absolute left-3 top-3 z-[400] inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-gray-800 shadow-sm dark:bg-[#15171C]/95 dark:text-white">
                  <IoLocationOutline size={13} className="text-primary-ink" />
                  <span>
                    {hasCoords
                      ? `${(form.addressLat as number).toFixed(6)}, ${(form.addressLng as number).toFixed(6)}`
                      : 'Não definido'}
                  </span>
                </div>
              </div>

              {mapError && (
                <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {mapError}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleUseMyLocation}
                    disabled={locating}
                    className="btn-neutral !px-3.5 !py-1.5 !text-xs font-medium disabled:opacity-50"
                  >
                    <IoLocateOutline size={14} />
                    {locating ? 'Localizando...' : 'Minha localização'}
                  </button>

                  <button
                    type="button"
                    onClick={handleGeocodeAddress}
                    disabled={geocoding}
                    className="btn-neutral !px-3.5 !py-1.5 !text-xs font-medium disabled:opacity-50"
                  >
                    <IoLocationOutline size={14} />
                    {geocoding ? 'Buscando...' : 'Localizar endereço'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setMapModalOpen(true)}
                  className="btn-neutral !px-3.5 !py-1.5 !text-xs font-medium"
                >
                  <IoMapOutline size={14} />
                  Ver mapa completo
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Card 3: Observações */}
        <section className="provix-panel !p-6">
          <div className="mb-3 flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-white">
            <IoClipboardOutline size={18} className="text-gray-700 dark:text-white/80" />
            <h2>Observações</h2>
          </div>
          <textarea
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            rows={3}
            placeholder="Adicione anotações ou observações internas sobre este cliente..."
            className={`${inp} uppercase`}
          />
        </section>

        {/* Botões alinhados à direita */}
        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={() => router.push(`/clientes/${id}`)}
            className="btn-neutral !px-5 !py-2.5 !text-xs font-semibold"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary !px-6 !py-2.5 !text-xs font-semibold disabled:opacity-50"
          >
            {loading ? (
              <>
                <IoSyncOutline size={14} className="animate-spin" />
                Salvando...
              </>
            ) : (
              'Salvar Alterações'
            )}
          </button>
        </div>
      </form>

      {/* Modal de mapa completo */}
      {mapModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMapModalOpen(false);
          }}
        >
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-black/10 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                  Ajustar localização no mapa
                </h3>
                <p className="text-xs text-gray-500 dark:text-white/50">
                  Clique no mapa ou arraste o pino para posicionar com precisão.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-black/10 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:border-white/10 dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="Fechar mapa"
              >
                <IoCloseOutline size={18} />
              </button>
            </div>
            <MapOsmCanvas
              height="440px"
              center={mapPos}
              marker={mapPos}
              markerDraggable
              onMarkerDragEnd={(lat, lng) => {
                setMapError(null);
                setForm((f) => (f ? { ...f, addressLat: lat, addressLng: lng } : f));
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
