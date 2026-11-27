'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getClient, updateClient } from '@/lib/isp-api';
import MapLocationPicker from '@/components/common/MapLocationPicker';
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

const emptyForm: ClientForm = {
  name: '',
  cpfCnpj: '',
  personType: '',
  inscricaoEstadual: '',
  rg: '',
  email: '',
  phone: '',
  whatsapp: '',
  birthDate: '',
  status: 'active',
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
};

export default function EditarClientePage() {
  const { id } = useParams();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<ClientForm | null>(null);

  useEffect(() => {
    if (!id) return;
    getClient(id as string)
      .then((r) => {
        const c = r.data;
        setForm({
          name: c.name || '',
          cpfCnpj: c.cpf_cnpj || '',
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
          addressZip: c.address_zip || '',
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
      <div className="flex justify-center py-12">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  const inp =
    'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Editar Cliente</h1>
      <form onSubmit={handleSubmit} className="max-w-4xl space-y-8">
        <section>
          <h2 className="text-lg font-semibold mb-4 text-primary">Dados Cadastrais</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium mb-1">Nome completo *</label>
              <input
                required
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">CPF/CNPJ</label>
              <input
                value={form.cpfCnpj}
                onChange={(e) => {
                  const cpfCnpj = e.target.value;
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
              <label className="block text-sm font-medium mb-1">Tipo de pessoa</label>
              <select
                value={form.personType}
                onChange={(e) => {
                  const personType = e.target.value;
                  setForm((f) => f ? {
                    ...f,
                    personType: personType as ClientForm['personType'],
                    inscricaoEstadual: isPessoaJuridica(personType, f.cpfCnpj) ? f.inscricaoEstadual : '',
                  } : f);
                }}
                className={inp}
              >
                <option value="">Selecione...</option>
                {PERSON_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            {isPessoaJuridica(form.personType, form.cpfCnpj) && (
              <div>
                <label className="block text-sm font-medium mb-1">Inscricao Estadual</label>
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
              <label className="block text-sm font-medium mb-1">RG</label>
              <input
                value={form.rg}
                onChange={(e) => set('rg', e.target.value)}
                className={inp}
                maxLength={30}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Data nascimento</label>
              <input
                type="date"
                value={form.birthDate}
                onChange={(e) => set('birthDate', e.target.value)}
                className={inp}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">E-mail</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                className={inp}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Telefone</label>
              <input
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                className={inp}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">WhatsApp</label>
              <input
                value={form.whatsapp}
                onChange={(e) => set('whatsapp', e.target.value)}
                className={inp}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => set('status', e.target.value)}
                className={inp}
              >
                <option value="active">Ativo</option>
                <option value="inactive">Inativo</option>
                <option value="suspended">Suspenso</option>
                <option value="cancelled">Cancelado</option>
              </select>
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold mb-4 text-primary">Endereco</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">CEP</label>
              <div className="flex gap-1">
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
                  className="px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded text-xs whitespace-nowrap"
                >
                  Buscar
                </button>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium mb-1">Rua</label>
              <input
                value={form.addressStreet}
                onChange={(e) => set('addressStreet', e.target.value)}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Numero</label>
              <input
                value={form.addressNumber}
                onChange={(e) => set('addressNumber', e.target.value)}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Complemento</label>
              <input
                value={form.addressComplement}
                onChange={(e) => set('addressComplement', e.target.value)}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Bairro</label>
              <input
                value={form.addressNeighborhood}
                onChange={(e) => set('addressNeighborhood', e.target.value)}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Cidade</label>
              <input
                value={form.addressCity}
                onChange={(e) => set('addressCity', e.target.value)}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Estado</label>
              <input
                value={form.addressState}
                onChange={(e) => set('addressState', e.target.value)}
                maxLength={2}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Codigo IBGE</label>
              <input
                value={form.addressIbgeCode}
                readOnly
                className={`${inp} bg-gray-50 dark:bg-gray-900`}
                placeholder="Preenchido pela busca de CEP"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Zona</label>
              <select
                value={form.addressZone}
                onChange={(e) => set('addressZone', e.target.value)}
                className={inp}
              >
                <option value="">Selecione...</option>
                {ADDRESS_ZONE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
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
              onChange={(lat, lng) =>
                setForm((f) => (f ? { ...f, addressLat: lat, addressLng: lng } : f))
              }
            />
          </div>
        </section>

        <section>
          <label className="block text-sm font-medium mb-1">Observacoes</label>
          <textarea
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            rows={3}
            className={`${inp} uppercase`}
          />
        </section>

        <div className="flex gap-3 pt-4 border-t border-gray-200 dark:border-gray-700">
          <button
            type="button"
            onClick={() => router.push(`/clientes/${id}`)}
            className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Salvando...
              </>
            ) : (
              'Salvar'
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
