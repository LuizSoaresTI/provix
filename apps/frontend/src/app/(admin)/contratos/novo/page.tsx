'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IoCalendarOutline,
  IoCashOutline,
  IoClipboardOutline,
  IoCubeOutline,
  IoDocumentTextOutline,
  IoLocationOutline,
  IoPersonOutline,
  IoShuffleOutline,
  IoSyncOutline,
} from 'react-icons/io5';
import {
  createContract,
  getClient,
  getServicePlansByPop,
  getPops,
} from '@/lib/isp-api';
import api from '@/lib/api';
import ClientSearchSelect, { type ClientOption } from '@/components/clients/ClientSearchSelect';
import ContractDiciFields from '@/components/contracts/ContractDiciFields';
import ContractInstallAddressSection from '@/components/contracts/ContractInstallAddressSection';
import { ACCESS_MEDIUM_OPTIONS, type AccessMedium } from '@/lib/contract-dici';
import {
  emptyInstallAddressForm,
  installAddressToCreatePayload,
  validateInstallAddressForm,
} from '@/lib/contract-install-address';
import { pickDefaultDueDay, useAllowedDueDays } from '@/hooks/useAllowedDueDays';
import PppoeLoginConflictAlert, {
  pppoeConflictMessage,
  usePppoeLoginCheck,
} from '@/components/contracts/PppoeLoginConflictAlert';
import { fmtCurrency, initials } from '@/lib/dashboard-utils';
import { formatCpfCnpj } from '@/lib/portal-utils';

type ClientSummary = {
  id: number;
  name: string;
  cpf_cnpj?: string | null;
  email?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  status?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_zip?: string | null;
};

function generateAlphanumericPassword(length = 6): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  const chars: string[] = [
    letters[Math.floor(Math.random() * letters.length)],
    digits[Math.floor(Math.random() * digits.length)],
  ];
  while (chars.length < length) {
    chars.push(all[Math.floor(Math.random() * all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function formatDocument(value?: string | null): string {
  if (!value) return '—';
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 || digits.length === 14) return formatCpfCnpj(digits);
  return value;
}

function formatClientStatusLabel(status?: string | null): { label: string; colorClass: string } {
  switch (status) {
    case 'active':
      return { label: 'Cadastro ativo', colorClass: 'text-emerald-700 dark:text-emerald-400' };
    case 'suspended':
      return { label: 'Cadastro suspenso', colorClass: 'text-amber-700 dark:text-amber-400' };
    case 'inactive':
      return { label: 'Cadastro inativo', colorClass: 'text-gray-600 dark:text-white/60' };
    case 'cancelled':
      return { label: 'Cadastro cancelado', colorClass: 'text-rose-600 dark:text-rose-400' };
    default:
      return { label: 'Não informado', colorClass: 'text-gray-500 dark:text-white/50' };
  }
}

export default function NovoContratoPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const presetClientId = searchParams.get('clientId') || '';

  const [loading, setLoading] = useState(false);
  const [selectedClient, setSelectedClient] = useState<ClientOption | null>(null);
  const [clientLoading, setClientLoading] = useState(false);
  const [plans, setPlans] = useState<any[]>([]);
  const [pops, setPops] = useState<any[]>([]);
  const [nasList, setNasList] = useState<any[]>([]);

  const [form, setForm] = useState({
    clientId: presetClientId,
    popId: '',
    nasId: '',
    servicePlanId: '',
    price: 0,
    dueDay: 10,
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    pppoeUsername: '',
    pppoePassword: '',
    ipAddress: '',
    macAddress: '',
    notes: '',
    accessMedium: '' as AccessMedium,
    accessTechnology: '',
  });
  const [installAddress, setInstallAddress] = useState(emptyInstallAddressForm);
  const { dueDays: dueDayOptions } = useAllowedDueDays();
  const pppoeConflict = usePppoeLoginCheck(form.pppoeUsername);

  useEffect(() => {
    setForm((f) =>
      dueDayOptions.includes(f.dueDay) ? f : { ...f, dueDay: pickDefaultDueDay(dueDayOptions) },
    );
  }, [dueDayOptions]);

  useEffect(() => {
    getPops().then((r) => setPops(r.data)).catch(() => {});
  }, []);

  // Carrega detalhes completos do cliente selecionado para a Ficha de Verificação Rápida
  useEffect(() => {
    const id = form.clientId;
    if (!id) {
      setSelectedClient(null);
      return;
    }

    let cancelled = false;
    setClientLoading(true);
    getClient(String(id))
      .then((r) => {
        if (!cancelled && r.data) {
          setSelectedClient(r.data);
        }
      })
      .catch(() => {
        if (!cancelled) setSelectedClient((prev) => (prev && String(prev.id) === String(id) ? prev : null));
      })
      .finally(() => {
        if (!cancelled) setClientLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [form.clientId]);

  const selectedPlan = useMemo(
    () => plans.find((p) => String(p.id) === String(form.servicePlanId)) || null,
    [plans, form.servicePlanId],
  );
  const selectedPop = useMemo(
    () => pops.find((p) => String(p.id) === String(form.popId)) || null,
    [pops, form.popId],
  );
  const selectedNas = useMemo(
    () => nasList.find((n) => String(n.id) === String(form.nasId)) || null,
    [nasList, form.nasId],
  );

  const handlePlanChange = (planId: string) => {
    const plan = plans.find((p) => String(p.id) === String(planId));
    setForm((f) => ({ ...f, servicePlanId: planId, price: plan ? +plan.price : 0 }));
  };

  const handlePopChange = async (popId: string) => {
    setForm((f) => ({ ...f, popId, nasId: '', servicePlanId: '', price: 0 }));
    setPlans([]);
    if (popId) {
      try {
        const [nasRes, plansRes] = await Promise.all([
          api.get(`/isp/nas/by-pop/${popId}`),
          getServicePlansByPop(popId),
        ]);
        setNasList(nasRes.data);
        setPlans(Array.isArray(plansRes.data) ? plansRes.data : []);
      } catch {
        setNasList([]);
        setPlans([]);
      }
    } else {
      setNasList([]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.clientId || !form.servicePlanId || !form.price) {
      alert('Selecione cliente e plano antes de salvar.');
      return;
    }
    if (!form.popId || !form.nasId) {
      alert('Selecione POP e NAS antes de salvar.');
      return;
    }
    const installError = validateInstallAddressForm(installAddress);
    if (installError) {
      alert(installError);
      return;
    }
    if (pppoeConflict) {
      alert(pppoeConflictMessage(pppoeConflict));
      return;
    }
    setLoading(true);
    try {
      await createContract({
        type: 'residencial',
        clientId: +form.clientId,
        popId: +form.popId,
        nasId: +form.nasId,
        servicePlanId: +form.servicePlanId,
        price: +form.price,
        paymentMethod: 'boleto',
        dueDay: +form.dueDay,
        startDate: form.startDate,
        endDate: form.endDate || undefined,
        pppoeUsername: form.pppoeUsername || undefined,
        pppoePassword: form.pppoePassword || undefined,
        macAddress: form.macAddress || undefined,
        notes: form.notes || undefined,
        ...(form.accessMedium && form.accessTechnology
          ? { accessMedium: form.accessMedium, accessTechnology: form.accessTechnology }
          : {}),
        ...installAddressToCreatePayload(installAddress),
      });
      router.push('/contratos');
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao criar contrato');
      setLoading(false);
    }
  };

  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const inp =
    'w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-black/25 disabled:bg-[#F5F6F8] disabled:text-gray-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/35 dark:focus:border-white/25 dark:disabled:bg-white/[0.02]';
  const lbl = 'mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80';

  // Formatação de endereço para a Ficha de Verificação Rápida
  const summaryAddress = useMemo(() => {
    const street = installAddress.sameAsClient
      ? selectedClient?.address_street
      : installAddress.street;
    const number = installAddress.sameAsClient
      ? selectedClient?.address_number
      : installAddress.number;
    const complement = installAddress.sameAsClient
      ? selectedClient?.address_complement
      : installAddress.complement;
    const neighborhood = installAddress.sameAsClient
      ? selectedClient?.address_neighborhood
      : installAddress.neighborhood;
    const city = installAddress.sameAsClient
      ? selectedClient?.address_city
      : installAddress.city;
    const state = installAddress.sameAsClient
      ? selectedClient?.address_state
      : installAddress.state;
    const zip = installAddress.sameAsClient
      ? selectedClient?.address_zip
      : installAddress.zip;

    const line1Parts = [
      [street, number].filter(Boolean).join(', '),
      complement,
    ].filter(Boolean);
    const line1 = [line1Parts.join(', '), neighborhood].filter(Boolean).join(' - ');
    const line2Parts = [
      [city, state].filter(Boolean).join(' - '),
      zip ? `CEP ${zip}` : '',
    ].filter(Boolean);
    const line2 = line2Parts.join(' · ');

    if (!line1 && !line2) return null;
    return { line1, line2 };
  }, [installAddress, selectedClient]);

  const mediumLabel = useMemo(() => {
    if (!form.accessMedium) return '';
    return (
      ACCESS_MEDIUM_OPTIONS.find((opt) => opt.value === form.accessMedium)?.label ||
      form.accessMedium
    );
  }, [form.accessMedium]);

  const contactText = useMemo(() => {
    if (!selectedClient) return '—';
    const parts = [selectedClient.whatsapp || selectedClient.phone, selectedClient.email]
      .map((p) => (p || '').trim())
      .filter(Boolean);
    return parts.length > 0 ? parts.join(' · ') : '—';
  }, [selectedClient]);

  const clientStatusMeta = formatClientStatusLabel(selectedClient?.status);

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-white/45"
      >
        <Link href="/contratos" className="transition-colors hover:text-gray-800 dark:hover:text-white">
          Contratos
        </Link>
        <span>/</span>
        <span className="font-semibold text-gray-800 dark:text-white">Novo Contrato</span>
      </nav>

      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          {/* Coluna Esquerda: Formulário em cards */}
          <div className="space-y-5 xl:col-span-8">
            {/* Card 1: Dados do Contrato */}
            <section className="provix-panel !p-6">
              <div className="mb-5 flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-white">
                <IoDocumentTextOutline size={18} className="text-gray-700 dark:text-white/80" />
                <h2>Dados do Contrato</h2>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className={lbl}>Cliente *</label>
                  {presetClientId ? (
                    <input
                      type="text"
                      readOnly
                      value={selectedClient?.name || ''}
                      placeholder="Carregando cliente..."
                      className={`${inp} cursor-not-allowed !bg-[#F5F6F8] dark:!bg-white/[0.03]`}
                    />
                  ) : (
                    <ClientSearchSelect
                      required
                      value={form.clientId}
                      selectedLabel={selectedClient?.name || ''}
                      onSelect={(client) => {
                        setSelectedClient(client);
                        set('clientId', client ? String(client.id) : '');
                      }}
                    />
                  )}
                </div>

                <div>
                  <label className={lbl}>POP *</label>
                  <select
                    required
                    value={form.popId}
                    onChange={(e) => handlePopChange(e.target.value)}
                    className={inp}
                  >
                    <option value="">Selecione...</option>
                    {pops.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={lbl}>NAS *</label>
                  <select
                    required
                    value={form.nasId}
                    onChange={(e) => set('nasId', e.target.value)}
                    disabled={!form.popId}
                    className={inp}
                  >
                    <option value="">
                      {form.popId ? 'Selecione...' : 'Selecione um POP primeiro'}
                    </option>
                    {nasList.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={lbl}>Plano *</label>
                  <select
                    required
                    value={form.servicePlanId}
                    onChange={(e) => handlePlanChange(e.target.value)}
                    disabled={!form.popId}
                    className={inp}
                  >
                    <option value="">
                      {form.popId ? 'Selecione...' : 'Selecione um POP primeiro'}
                    </option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {fmtCurrency(+p.price)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={lbl}>Valor (R$)</label>
                  <input
                    type="text"
                    readOnly
                    value={form.servicePlanId ? fmtCurrency(+form.price) : ''}
                    placeholder="SELECIONE UM PLANO"
                    className={`${inp} cursor-not-allowed !bg-[#F5F6F8] text-gray-600 tabular-nums dark:!bg-white/[0.03] dark:text-white/70`}
                  />
                </div>

                <div>
                  <label className={lbl}>Vencimento *</label>
                  <div className="relative">
                    <select
                      required
                      value={form.dueDay}
                      onChange={(e) => set('dueDay', +e.target.value)}
                      className={`${inp} pr-9`}
                    >
                      <option value="">Selecione...</option>
                      {dueDayOptions.map((d) => (
                        <option key={d} value={d}>
                          Dia {d}
                        </option>
                      ))}
                    </select>
                    <IoCalendarOutline
                      size={15}
                      className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                  </div>
                </div>
              </div>

              {/* Vigência e Conexão (campos técnicos preservados) */}
              <div className="my-5 border-t border-black/[0.06] dark:border-white/[0.08]" />

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className={lbl}>Data Início *</label>
                  <input
                    type="date"
                    required
                    value={form.startDate}
                    onChange={(e) => set('startDate', e.target.value)}
                    className={inp}
                  />
                </div>

                <div>
                  <label className={lbl}>Data Fim</label>
                  <input
                    type="date"
                    value={form.endDate}
                    onChange={(e) => set('endDate', e.target.value)}
                    className={inp}
                  />
                </div>

                <div>
                  <label className={lbl}>PPPoE Username</label>
                  <input
                    value={form.pppoeUsername}
                    onChange={(e) => set('pppoeUsername', e.target.value)}
                    placeholder="usuario.pppoe"
                    className={inp}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                  <PppoeLoginConflictAlert conflict={pppoeConflict} />
                </div>

                <div>
                  <label className={lbl}>PPPoE Password</label>
                  <div className="relative flex items-center">
                    <input
                      data-case="preserve"
                      value={form.pppoePassword}
                      onChange={(e) => set('pppoePassword', e.target.value)}
                      placeholder="Senha de conexão"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      className={`${inp} pr-24`}
                    />
                    <button
                      type="button"
                      onClick={() => set('pppoePassword', generateAlphanumericPassword(6))}
                      className="absolute right-1.5 inline-flex items-center gap-1 rounded-full bg-[#111215] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#272930] dark:bg-white dark:text-[#111215]"
                      title="Gerar senha aleatória de 6 caracteres (letras e números)"
                    >
                      <IoShuffleOutline size={13} />
                      Gerar
                    </button>
                  </div>
                </div>

                <div>
                  <label className={lbl}>IP Address</label>
                  <input
                    value={form.ipAddress}
                    onChange={(e) => set('ipAddress', e.target.value)}
                    placeholder="Opcional"
                    className={inp}
                  />
                </div>

                <div>
                  <label className={lbl}>MAC Address</label>
                  <input
                    value={form.macAddress}
                    onChange={(e) => set('macAddress', e.target.value)}
                    placeholder="AA:BB:CC:DD:EE:FF"
                    className={inp}
                  />
                </div>
              </div>
            </section>

            {/* Card 2: Classificação Anatel DICI */}
            <ContractDiciFields
              mode="create"
              className="!mt-0"
              accessMedium={form.accessMedium}
              accessTechnology={form.accessTechnology}
              onChange={({ accessMedium, accessTechnology }) =>
                setForm((f) => ({ ...f, accessMedium, accessTechnology }))
              }
            />

            {/* Card 3: Endereço de instalação */}
            <ContractInstallAddressSection
              value={installAddress}
              onChange={setInstallAddress}
              inputClass={inp}
            />

            {/* Card 4: Observações */}
            <section className="provix-panel !p-6">
              <div className="mb-3 flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-white">
                <IoClipboardOutline size={18} className="text-gray-700 dark:text-white/80" />
                <h2>Observações</h2>
              </div>
              <textarea
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                rows={3}
                placeholder="Adicione anotações ou observações internas sobre este contrato..."
                className={inp}
              />
            </section>

            {/* Botões de ação */}
            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => router.push('/contratos')}
                className="btn-neutral !px-5 !py-2.5 !text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading || !!pppoeConflict}
                className="btn-primary !px-6 !py-2.5 !text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <IoSyncOutline size={14} className="animate-spin" />
                    Salvando...
                  </>
                ) : (
                  'Salvar'
                )}
              </button>
            </div>
          </div>

          {/* Coluna Direita: Widget Lateral — Resumo do Cliente (Ficha de verificação rápida) */}
          <aside className="xl:col-span-4 xl:sticky xl:top-2">
            <div className="provix-panel !p-6">
              {/* Cabeçalho da ficha */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 text-gray-700 dark:text-white/80">
                    <IoPersonOutline size={17} />
                  </span>
                  <div>
                    <h2 className="text-[14px] font-bold leading-tight text-gray-900 dark:text-white">
                      Resumo do Cliente
                    </h2>
                    <p className="mt-0.5 text-[11px] text-gray-400 dark:text-white/45">
                      Ficha de verificação rápida
                    </p>
                  </div>
                </div>

                {selectedClient ? (
                  <span className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Selecionado
                  </span>
                ) : (
                  <span className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-1 text-[10px] font-semibold text-gray-500 dark:bg-white/[0.06] dark:text-white/50">
                    <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />
                    Aguardando
                  </span>
                )}
              </div>

              {/* Perfil do cliente */}
              {clientLoading && !selectedClient ? (
                <div className="flex items-center justify-center py-8">
                  <IoSyncOutline size={20} className="animate-spin text-gray-400" />
                </div>
              ) : selectedClient ? (
                <div className="mt-5">
                  <div className="flex items-center gap-3">
                    <div className="provix-avatar-sm !h-9 !w-9 !text-xs">
                      {initials(selectedClient.name || '?')}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-gray-900 dark:text-white">
                        {selectedClient.name}
                      </div>
                      <div className="text-[11px] text-gray-400 dark:text-white/45">
                        Cliente #{selectedClient.id}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    <div>
                      <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                        CPF / CNPJ
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-gray-900 tabular-nums dark:text-white/90">
                        {formatDocument(selectedClient.cpf_cnpj)}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Contato
                      </div>
                      <div className="mt-0.5 break-words text-xs font-medium text-gray-700 dark:text-white/75">
                        {contactText}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-5 rounded-2xl border border-dashed border-black/10 bg-[#F9FAFB] p-4 text-center dark:border-white/10 dark:bg-white/[0.02]">
                  <p className="text-xs leading-relaxed text-gray-500 dark:text-white/50">
                    Selecione um cliente ao lado para visualizar CPF, contato, endereço e validar os dados do contrato.
                  </p>
                </div>
              )}

              {/* Divisor */}
              <div className="my-5 border-t border-black/[0.06] dark:border-white/[0.08]" />

              {/* Dados do contrato em tempo real */}
              <div className="space-y-3.5">
                <div className="flex items-start gap-2.5">
                  <IoCubeOutline
                    size={15}
                    className="mt-0.5 flex-shrink-0 text-gray-400 dark:text-white/45"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                      Plano
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-gray-900 dark:text-white">
                      {selectedPlan ? selectedPlan.name : 'Não selecionado'}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <IoCashOutline
                    size={15}
                    className="mt-0.5 flex-shrink-0 text-gray-400 dark:text-white/45"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                      Valor
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-gray-900 tabular-nums dark:text-white">
                      {selectedPlan ? `${fmtCurrency(+form.price)} / mês` : '—'}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <IoCalendarOutline
                    size={15}
                    className="mt-0.5 flex-shrink-0 text-gray-400 dark:text-white/45"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                      Vencimento
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-gray-900 dark:text-white">
                      Dia {form.dueDay}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <IoLocationOutline
                    size={15}
                    className="mt-0.5 flex-shrink-0 text-gray-400 dark:text-white/45"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-gray-400 dark:text-white/45">
                      Endereço de instalação
                    </div>
                    {summaryAddress ? (
                      <div className="mt-0.5 text-xs font-medium leading-relaxed text-gray-800 dark:text-white/80">
                        {summaryAddress.line1 && <div>{summaryAddress.line1}</div>}
                        {summaryAddress.line2 && (
                          <div className="text-gray-500 dark:text-white/55">
                            {summaryAddress.line2}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-0.5 text-xs text-gray-400 dark:text-white/40">
                        Não informado
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Divisor */}
              <div className="my-5 border-t border-black/[0.06] dark:border-white/[0.08]" />

              {/* Status da verificação */}
              <div className="space-y-1.5 text-xs">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-white/45">
                  Status da verificação
                </div>
                <div className="text-gray-600 dark:text-white/65">
                  Viabilidade:{' '}
                  <strong className="font-semibold text-gray-900 dark:text-white">
                    {selectedPop && selectedNas
                      ? `${selectedPop.name} · ${selectedNas.name}${mediumLabel ? ` (${mediumLabel})` : ''}`
                      : selectedPop
                        ? `${selectedPop.name} (selecione o NAS)`
                        : 'Aguardando POP e NAS'}
                  </strong>
                </div>
                <div className="text-gray-600 dark:text-white/65">
                  Situação:{' '}
                  <strong className={`font-semibold ${clientStatusMeta.colorClass}`}>
                    {selectedClient ? clientStatusMeta.label : 'Aguardando cliente'}
                  </strong>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
}
