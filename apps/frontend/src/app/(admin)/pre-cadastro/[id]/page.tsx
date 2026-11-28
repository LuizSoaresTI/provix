'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';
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
import { formatCpfCnpj } from '@/lib/portal-utils';
import MapLocationPicker from '@/components/common/MapLocationPicker';
import { buildMapAddressQuery, parseCoord } from '@/lib/map-address-query';
import ApprovePreRegistrationForm from '@/components/pre-registrations/ApprovePreRegistrationForm';
import {
  PRE_REGISTRATION_STATUS_LABEL,
  getPreRegistration,
  getPreRegistrationOptionsAuth,
  preRegistrationError,
  rejectPreRegistration,
  updatePreRegistration,
  type PreRegistrationDetail,
  type PreRegistrationOptions,
  type PreRegistrationStatus,
} from '@/lib/pre-registration-api';

type EditForm = {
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

const PERSON_LABEL: Record<string, string> = {
  pf: 'Pessoa Fisica',
  pj: 'Pessoa Juridica',
  uso_proprio: 'Uso proprio',
};

const ZONE_LABEL: Record<string, string> = {
  urbana: 'Urbana',
  rural: 'Rural',
};

function text(value?: string | number | null) {
  if (value == null) return '-';
  const raw = String(value).trim();
  return raw || '-';
}

function formatDate(value?: string | null) {
  if (!value) return '-';
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '-';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatWhen(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' });
}

function statusClass(status: PreRegistrationStatus) {
  if (status === 'approved') return 'bg-green-100 text-green-800';
  if (status === 'rejected') return 'bg-red-100 text-red-800';
  return 'bg-orange-100 text-orange-800';
}

export default function PreCadastroDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { permissions, loading: authLoading } = useAuth();
  const canView = hasModulePermission(permissions, 'clients', 'view');
  const canApprove = hasModulePermission(permissions, 'clients', 'create');
  const canEdit = hasModulePermission(permissions, 'clients', 'edit');
  const [row, setRow] = useState<PreRegistrationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [approving, setApproving] = useState(false);
  const [form, setForm] = useState<EditForm | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    if (!id) return;
    setLoading(true);
    getPreRegistration(id)
      .then((response) => setRow(response.data))
      .catch((err) => setError(preRegistrationError(err, 'Pre-cadastro nao encontrado')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!authLoading && !canView) router.replace('/dashboard');
  }, [authLoading, canView, router]);

  useEffect(() => {
    if (!canView || !id) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, id]);

  const startEdit = () => {
    if (!row) return;
    setError('');
    setForm({
      name: row.name || '',
      cpfCnpj: formatCpfCnpj(row.cpf_cnpj || ''),
      personType: (row.person_type || '') as PersonType,
      inscricaoEstadual: row.inscricao_estadual || '',
      rg: row.rg || '',
      email: row.email || '',
      phone: row.phone || '',
      whatsapp: row.whatsapp || '',
      birthDate: row.birth_date || '',
      addressStreet: row.address_street || '',
      addressNumber: row.address_number || '',
      addressComplement: row.address_complement || '',
      addressNeighborhood: row.address_neighborhood || '',
      addressCity: row.address_city || '',
      addressState: row.address_state || '',
      addressIbgeCode: row.address_ibge_code || '',
      addressZone: (row.address_zone || '') as AddressZone,
      addressZip: row.address_zip || '',
      addressLat: parseCoord(row.address_lat) ?? null,
      addressLng: parseCoord(row.address_lng) ?? null,
      notes: row.notes || '',
      servicePlanId: row.service_plan_id ? String(row.service_plan_id) : '',
      dueDay: row.due_day ? String(row.due_day) : '',
    });
    setApproving(false);
    setEditing(true);
  };

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!id || !form) return;
    const digits = form.cpfCnpj.replace(/\D/g, '');
    if (form.name.trim().length < 3) {
      setError('Preencha o nome completo.');
      return;
    }
    if (digits.length !== 11 && digits.length !== 14) {
      setError('Informe um CPF ou CNPJ valido.');
      return;
    }
    if (!form.servicePlanId || !form.dueDay) {
      setError('Escolha o plano e o dia de vencimento.');
      return;
    }
    setActing(true);
    setError('');
    try {
      const { data } = await updatePreRegistration(id, {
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
      setRow(data);
      setEditing(false);
    } catch (err) {
      setError(preRegistrationError(err, 'Nao foi possivel salvar.'));
    } finally {
      setActing(false);
    }
  };

  const reject = async () => {
    if (!id) return;
    setActing(true);
    setError('');
    try {
      const { data } = await rejectPreRegistration(id, reason);
      setRow(data);
      setReason('');
    } catch (err) {
      setError(preRegistrationError(err, 'Nao foi possivel recusar.'));
    } finally {
      setActing(false);
    }
  };

  if (authLoading || !canView) return null;

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  if (!row) {
    return <p className="text-sm text-[#DC2626]">{error || 'Pre-cadastro nao encontrado'}</p>;
  }

  const fields: Array<[string, string]> = [
    ['Nome', text(row.name)],
    ['CPF/CNPJ', text(row.cpf_cnpj)],
    ['Tipo de pessoa', PERSON_LABEL[row.person_type || ''] || '-'],
    ['Inscricao Estadual', text(row.inscricao_estadual)],
    ['RG', text(row.rg)],
    ['Data nascimento', formatDate(row.birth_date)],
    ['E-mail', text(row.email)],
    ['Telefone', text(row.phone)],
    ['WhatsApp', text(row.whatsapp)],
    ['CEP', text(row.address_zip)],
    ['Rua', text(row.address_street)],
    ['Numero', text(row.address_number)],
    ['Complemento', text(row.address_complement)],
    ['Bairro', text(row.address_neighborhood)],
    ['Cidade', text(row.address_city)],
    ['Estado', text(row.address_state)],
    ['Codigo IBGE', text(row.address_ibge_code)],
    ['Zona', ZONE_LABEL[row.address_zone || ''] || '-'],
    ['Observacao', text(row.notes)],
    ['Plano', row.service_plan_name ? `${row.service_plan_name}${row.service_plan_price != null ? ` — R$ ${Number(row.service_plan_price).toFixed(2).replace('.', ',')}` : ''}` : '-'],
    ['Vencimento', row.due_day ? `Dia ${row.due_day}` : '-'],
    ['Pagamento', row.payment_method === 'boleto' ? 'Boleto' : 'Carne'],
    ['Senha da central', text(row.portal_password)],
  ];

  return (
    <div className="max-w-4xl">
      <button type="button" onClick={() => router.push('/pre-cadastro')} className="mb-4 text-sm provix-label hover:underline">
        Voltar para a lista
      </button>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>{row.name}</h1>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${statusClass(row.status)}`}>
          {PRE_REGISTRATION_STATUS_LABEL[row.status] || row.status}
        </span>
        {row.status === 'pending' && canEdit && !editing && (
          <button type="button" onClick={startEdit} className="btn-neutral ml-auto">
            Editar
          </button>
        )}
      </div>
      <p className="mb-6 text-sm provix-label">Enviado em {formatWhen(row.created_at)}</p>

      <section className="rounded-xl border p-5" style={{ borderColor: 'var(--border)', background: 'var(--card)' }}>
        <h2 className="mb-4 text-lg font-semibold text-[#DC2626]">Dados do pre-cadastro</h2>
        {editing && form ? (
          <EditFields
            form={form}
            setForm={setForm}
            saving={acting}
            error={error}
            onCancel={() => { setEditing(false); setError(''); }}
            onSubmit={saveEdit}
          />
        ) : (
        <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs provix-label">{label}</dt>
              <dd className="text-sm" style={{ color: 'var(--foreground)' }}>{value}</dd>
            </div>
          ))}
          <div className="md:col-span-2">
            <MapLocationPicker
              readOnly
              addressQuery={buildMapAddressQuery({
                street: row.address_street,
                number: row.address_number,
                neighborhood: row.address_neighborhood,
                city: row.address_city,
                state: row.address_state,
              })}
              initialLat={parseCoord(row.address_lat)}
              initialLng={parseCoord(row.address_lng)}
            />
          </div>
        </dl>
        )}
      </section>

      {row.status === 'approved' && row.client_id && (
        <div className="mt-4 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          Cadastro e contrato criados.
          {' '}
          <button type="button" onClick={() => router.push(`/clientes/${row.client_id}`)} className="font-medium underline">
            Abrir cliente #{row.client_id}
          </button>
          {row.contract_id ? (
            <>
              {' · '}
              <button type="button" onClick={() => router.push(`/clientes/${row.client_id}/contratos/${row.contract_id}`)} className="font-medium underline">
                Abrir contrato #{row.contract_id}
              </button>
            </>
          ) : null}
          {row.reviewed_by_name ? ` por ${row.reviewed_by_name}` : ''} em {formatWhen(row.reviewed_at)}.
        </div>
      )}

      {row.status === 'rejected' && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p>Recusado{row.reviewed_by_name ? ` por ${row.reviewed_by_name}` : ''} em {formatWhen(row.reviewed_at)}.</p>
          {row.rejection_reason && <p className="mt-2">Motivo: {row.rejection_reason}</p>}
        </div>
      )}

      {row.status === 'pending' && !editing && (canApprove || canEdit) && (
        <section className="mt-4 rounded-xl border p-5" style={{ borderColor: 'var(--border)', background: 'var(--card)' }}>
          <h2 className="mb-2 text-lg font-semibold text-[#DC2626]">Decisao</h2>
          {approving && canApprove ? (
            <ApprovePreRegistrationForm
              row={row}
              onCancel={() => { setApproving(false); setError(''); }}
              onApproved={(clientId, contractId) => router.push(`/clientes/${clientId}/contratos/${contractId}`)}
            />
          ) : (
          <>
          <p className="mb-4 text-sm provix-label">
            Aprovar abre o contrato. Plano, vencimento, carne e senha da central ja estao nesta ficha.
          </p>
          {error && <p className="mb-3 text-sm text-[#DC2626]">{error}</p>}
          <div className="flex flex-wrap items-end gap-3">
            {canApprove && (
              <button
                type="button"
                onClick={() => { setError(''); setApproving(true); }}
                disabled={acting}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
              >
                Aprovar
              </button>
            )}
            {canEdit && (
              <div className="min-w-[240px] flex-1">
                <label className="mb-1 block text-xs provix-label">Motivo da recusa</label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={2}
                  maxLength={500}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
                />
              </div>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={reject}
                disabled={acting}
                className="btn-neutral"
              >
                Recusar
              </button>
            )}
          </div>
          </>
          )}
        </section>
      )}

      {row.status === 'pending' && !editing && error && !(canApprove || canEdit) && (
        <p className="mt-4 text-sm text-[#DC2626]">{error}</p>
      )}
    </div>
  );
}

function EditFields({
  form,
  setForm,
  saving,
  error,
  onCancel,
  onSubmit,
}: {
  form: EditForm;
  setForm: (value: EditForm | ((current: EditForm | null) => EditForm | null)) => void;
  saving: boolean;
  error: string;
  onCancel: () => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const [options, setOptions] = useState<PreRegistrationOptions | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(false);

  const set = (key: Exclude<keyof EditForm, 'addressLat' | 'addressLng'>, value: string) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  };

  useEffect(() => {
    const zip = form.addressZip.replace(/\D/g, '');
    if (zip.length !== 8 || !form.addressStreet.trim() || !form.addressCity.trim()) {
      setOptions(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setOptionsLoading(true);
      getPreRegistrationOptionsAuth(form.addressCity.trim())
        .then((response) => {
          const next = response.data as PreRegistrationOptions;
          setOptions(next);
          setForm((current) => {
            if (!current) return current;
            const planOk = next.plans.some((plan) => String(plan.id) === current.servicePlanId);
            const dueOk = next.dueDays.some((day) => String(day) === current.dueDay);
            return {
              ...current,
              servicePlanId: next.served && planOk ? current.servicePlanId : '',
              dueDay: next.served && dueOk ? current.dueDay : '',
            };
          });
        })
        .catch(() => setOptions(null))
        .finally(() => setOptionsLoading(false));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [form.addressZip, form.addressStreet, form.addressCity, setForm]);

  const handleCepSearch = async () => {
    const cep = form.addressZip.replace(/\D/g, '');
    if (cep.length !== 8) return;
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const data = await response.json();
      if (!data.erro) {
        setForm((current) => (current ? { ...current, ...fieldsFromViaCep(data) } : current));
      }
    } catch {
      /* a busca de CEP e opcional */
    }
  };

  const inp = 'w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]';
  const fieldStyle = { background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className="mb-1 block text-sm font-medium">Nome completo *</label>
          <input required minLength={3} value={form.name} onChange={(e) => set('name', e.target.value)} className={`${inp} uppercase`} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">CPF/CNPJ *</label>
          <input
            required
            value={form.cpfCnpj}
            onChange={(e) => {
              const cpfCnpj = formatCpfCnpj(e.target.value);
              setForm((current) => {
                if (!current) return current;
                const next = { ...current, cpfCnpj };
                if (current.personType !== 'uso_proprio') next.personType = inferPersonTypeFromDocument(cpfCnpj);
                if (!isPessoaJuridica(next.personType, cpfCnpj)) next.inscricaoEstadual = '';
                return next;
              });
            }}
            className={inp}
            style={fieldStyle}
            inputMode="numeric"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Tipo de pessoa</label>
          <select
            value={form.personType}
            onChange={(e) => {
              const personType = e.target.value as PersonType;
              setForm((current) => current ? {
                ...current,
                personType,
                inscricaoEstadual: isPessoaJuridica(personType, current.cpfCnpj) ? current.inscricaoEstadual : '',
              } : current);
            }}
            className={inp}
            style={fieldStyle}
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
              style={fieldStyle}
              inputMode="numeric"
              placeholder="Somente numeros"
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-sm font-medium">RG</label>
          <input value={form.rg} onChange={(e) => set('rg', e.target.value)} maxLength={30} className={inp} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Data nascimento</label>
          <input type="date" value={form.birthDate} onChange={(e) => set('birthDate', e.target.value)} className={inp} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">E-mail</label>
          <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className={inp} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Telefone</label>
          <input value={form.phone} onChange={(e) => set('phone', e.target.value)} maxLength={20} className={inp} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">WhatsApp</label>
          <input value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} maxLength={20} className={inp} style={fieldStyle} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div>
          <label className="mb-1 block text-sm font-medium">CEP</label>
          <div className="flex gap-1">
            <input
              value={form.addressZip}
              onChange={(e) => set('addressZip', formatCepInput(e.target.value))}
              inputMode="numeric"
              maxLength={9}
              placeholder="00000-000"
              className={inp}
              style={fieldStyle}
            />
            <button type="button" onClick={handleCepSearch} className="rounded bg-gray-200 px-2 py-1 text-xs dark:bg-gray-700">Buscar</button>
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="mb-1 block text-sm font-medium">Rua</label>
          <input value={form.addressStreet} onChange={(e) => set('addressStreet', e.target.value)} className={`${inp} uppercase`} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Numero</label>
          <input value={form.addressNumber} onChange={(e) => set('addressNumber', e.target.value)} className={`${inp} uppercase`} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Complemento</label>
          <input value={form.addressComplement} onChange={(e) => set('addressComplement', e.target.value)} className={`${inp} uppercase`} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Bairro</label>
          <input value={form.addressNeighborhood} onChange={(e) => set('addressNeighborhood', e.target.value)} className={`${inp} uppercase`} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Cidade</label>
          <input value={form.addressCity} onChange={(e) => set('addressCity', e.target.value)} className={`${inp} uppercase`} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Estado</label>
          <input value={form.addressState} onChange={(e) => set('addressState', e.target.value)} maxLength={2} className={`${inp} uppercase`} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Codigo IBGE</label>
          <input value={form.addressIbgeCode} readOnly className={inp} style={fieldStyle} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Zona</label>
          <select value={form.addressZone} onChange={(e) => set('addressZone', e.target.value)} className={inp} style={fieldStyle}>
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
          onChange={(lat, lng) => setForm((current) => (current ? { ...current, addressLat: lat, addressLng: lng } : current))}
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
          style={fieldStyle}
        />
      </div>
      {optionsLoading && <p className="text-sm provix-label">Conferindo a cidade...</p>}
      {options && !options.served && options.message && (
        <p className="text-sm text-[#DC2626]">{options.message}</p>
      )}
      {options?.served && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">Plano *</label>
            <select required value={form.servicePlanId} onChange={(e) => set('servicePlanId', e.target.value)} className={inp} style={fieldStyle}>
              <option value="">Selecione...</option>
              {options.plans.map((plan) => (
                <option key={plan.id} value={plan.id}>{plan.name} — R$ {Number(plan.price).toFixed(2).replace('.', ',')}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Vencimento *</label>
            <select required value={form.dueDay} onChange={(e) => set('dueDay', e.target.value)} className={inp} style={fieldStyle}>
              <option value="">Selecione...</option>
              {options.dueDays.map((day) => (
                <option key={day} value={day}>Dia {day}</option>
              ))}
            </select>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-[#DC2626]">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="btn-neutral" disabled={saving}>Cancelar</button>
        <button type="submit" disabled={saving || optionsLoading || !!(options && !options.served)} className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50">
          {saving ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </form>
  );
}
