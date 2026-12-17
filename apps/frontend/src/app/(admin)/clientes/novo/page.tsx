'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  IoAlertCircleOutline,
  IoCheckmarkCircleOutline,
  IoDocumentTextOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoIdCardOutline,
  IoShuffleOutline,
  IoSyncOutline,
} from 'react-icons/io5';
import { createClient, checkClientCpf, getServicePlansByPop } from '@/lib/isp-api';
import {
  generateAlphanumericPassword,
  lookupCnpj,
  maskCpfCnpj,
} from '@/lib/cnpj-lookup';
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
import api from '@/lib/api';
import ContractDiciFields from '@/components/contracts/ContractDiciFields';
import PaymentAccountSelect, {
  usePaymentAccountSelection,
} from '@/components/contracts/PaymentAccountSelect';
import MapLocationPicker from '@/components/common/MapLocationPicker';
import { buildMapAddressQuery } from '@/lib/map-address-query';
import type { AccessMedium } from '@/lib/contract-dici';
import { pickDefaultDueDay, useAllowedDueDays } from '@/hooks/useAllowedDueDays';
import PppoeLoginConflictAlert, {
  pppoeConflictMessage,
  usePppoeLoginCheck,
} from '@/components/contracts/PppoeLoginConflictAlert';
import PlanSearchSelect from '@/components/service-plans/PlanSearchSelect';

export default function NovoClientePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [cnpjStatus, setCnpjStatus] = useState<string | null>(null);
  const [showPortalPassword, setShowPortalPassword] = useState(false);
  const lastFetchedCnpjRef = useRef<string>('');
  const [plans, setPlans] = useState<any[]>([]);
  const [pops, setPops] = useState<any[]>([]);
  const [nasList, setNasList] = useState<any[]>([]);

  const {
    value: paymentAccountId,
    setValue: setPaymentAccountId,
    loading: paymentAccountsLoading,
  } = usePaymentAccountSelection(null, null);

  // Client fields
  const [client, setClient] = useState({
    name: '',
    cpfCnpj: '',
    rg: '',
    personType: '' as PersonType,
    inscricaoEstadual: '',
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
    addressZone: '' as AddressZone,
    addressZip: '',
    addressLat: null as number | null,
    addressLng: null as number | null,
    notes: '',
  });

  // Contract fields
  const [contract, setContract] = useState({
    type: 'residencial',
    popId: '',
    nasId: '',
    servicePlanId: '',
    pppoeUsername: '',
    pppoePassword: '',
    portalPassword: '',
    macAddress: '',
    price: 0,
    paymentMethod: 'boleto',
    dueDay: 10,
    startDate: new Date().toISOString().split('T')[0],
    installationAddress: '',
    billingAddress: '',
    accessMedium: '' as AccessMedium,
    accessTechnology: '',
  });

  const [generateInstallationOccurrence, setGenerateInstallationOccurrence] = useState(false);
  const [cpfWarning, setCpfWarning] = useState<{
    client_id: number;
    client_name: string;
    contract_id?: number;
    contract_status?: string;
  } | null>(null);
  const cpfCheckRef = useRef<ReturnType<typeof setTimeout>>();

  // Comodato
  const [comodato, setComodato] = useState({
    equipmentType: '',
    brand: '',
    model: '',
    serialNumber: '',
    macAddress: '',
    deliveredAt: '',
  });

  const { dueDays } = useAllowedDueDays();
  const pppoeConflict = usePppoeLoginCheck(contract.pppoeUsername);

  useEffect(() => {
    api.get('/isp/pops').then((r) => setPops(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    setContract((c) =>
      dueDays.includes(c.dueDay) ? c : { ...c, dueDay: pickDefaultDueDay(dueDays) },
    );
  }, [dueDays]);

  const handlePopChange = async (popId: string) => {
    setContract((c) => ({ ...c, popId, nasId: '', servicePlanId: '', price: 0 }));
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

  const handlePlanChange = (planId: string) => {
    const plan = plans.find((p) => String(p.id) === String(planId));
    setContract((c) => ({ ...c, servicePlanId: planId, price: plan ? +plan.price : 0 }));
  };

  const handleCepSearch = async () => {
    const cep = client.addressZip.replace(/\D/g, '');
    if (cep.length !== 8) return;
    setCepLoading(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      if (!d.erro) {
        setClient((c) => ({
          ...c,
          ...fieldsFromViaCep(d),
        }));
      }
    } catch {
      // ignora erro de consulta externa
    } finally {
      setCepLoading(false);
    }
  };

  const handleCpfChange = (rawValue: string) => {
    const formatted = maskCpfCnpj(rawValue);
    const digits = formatted.replace(/\D/g, '');

    setClient((c) => {
      const next = { ...c, cpfCnpj: formatted };
      if (digits.length === 14) {
        next.personType = 'pj';
      } else if (c.personType !== 'uso_proprio') {
        next.personType = inferPersonTypeFromDocument(digits);
      }
      if (!isPessoaJuridica(next.personType, formatted)) {
        next.inscricaoEstadual = '';
      }
      return next;
    });

    clearTimeout(cpfCheckRef.current);

    if (digits.length < 14) {
      lastFetchedCnpjRef.current = '';
      setCnpjStatus(null);
    }

    if (digits.length !== 11 && digits.length !== 14) {
      setCpfWarning(null);
      return;
    }

    cpfCheckRef.current = setTimeout(async () => {
      try {
        const { data } = await checkClientCpf(digits);
        setCpfWarning(data.exists ? data : null);
      } catch {
        setCpfWarning(null);
      }

      if (digits.length === 14 && lastFetchedCnpjRef.current !== digits) {
        lastFetchedCnpjRef.current = digits;
        setCnpjLoading(true);
        setCnpjStatus(null);
        try {
          const found = await lookupCnpj(digits);
          if (found) {
            setClient((c) => ({
              ...c,
              personType: 'pj',
              name: c.name.trim() ? c.name : found.razaoSocial || c.name,
              inscricaoEstadual: found.inscricaoEstadual || c.inscricaoEstadual,
              email: c.email.trim() ? c.email : found.email || c.email,
              phone: c.phone.trim() ? c.phone : found.phone || c.phone,
              addressZip: found.addressZip || c.addressZip,
              addressStreet: found.addressStreet || c.addressStreet,
              addressNumber: found.addressNumber || c.addressNumber,
              addressComplement: found.addressComplement || c.addressComplement,
              addressNeighborhood: found.addressNeighborhood || c.addressNeighborhood,
              addressCity: found.addressCity || c.addressCity,
              addressState: found.addressState || c.addressState,
              addressIbgeCode: found.addressIbgeCode || c.addressIbgeCode,
            }));
            setCnpjStatus(
              found.inscricaoEstadual
                ? 'Dados do CNPJ e Inscrição Estadual preenchidos'
                : 'Dados do CNPJ e endereço preenchidos',
            );
          } else {
            setCnpjStatus('CNPJ não localizado nas bases públicas');
          }
        } finally {
          setCnpjLoading(false);
        }
      }
    }, 400);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cpfWarning) return;
    if (pppoeConflict) {
      alert(pppoeConflictMessage(pppoeConflict));
      return;
    }
    const portalPassword = contract.portalPassword.trim();
    if (portalPassword.length < 6) {
      alert('Senha da central deve ter no minimo 6 caracteres');
      return;
    }
    setLoading(true);
    try {
      const clientRes = await createClient({
        ...client,
        personType: client.personType || undefined,
        email: client.email || undefined,
        birthDate: client.birthDate || undefined,
        addressIbgeCode: client.addressIbgeCode || undefined,
        addressZone: client.addressZone || undefined,
        addressLat: client.addressLat ?? undefined,
        addressLng: client.addressLng ?? undefined,
      });
      const clientId = clientRes.data.id;

      const contractData: any = {
        ...contract,
        clientId,
        portalPassword,
        paymentType: contract.paymentMethod,
        generateInstallationOccurrence,
      };
      if (contract.type === 'residencial_comodato') contractData.comodato = comodato;
      if (contract.accessMedium && contract.accessTechnology) {
        contractData.accessMedium = contract.accessMedium;
        contractData.accessTechnology = contract.accessTechnology;
      }
      if (paymentAccountId) {
        contractData.paymentAccountId = Number(paymentAccountId);
      }

      await api.post('/isp/contracts', contractData);
      router.push(`/clientes/${clientId}`);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao cadastrar');
      setLoading(false);
    }
  };

  const inp =
    'w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-black/25 disabled:bg-[#F5F6F8] disabled:text-gray-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/35 dark:focus:border-white/25 dark:disabled:bg-white/[0.02]';
  const lbl = 'mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80';

  return (
    <div className="space-y-5">
      {/* Breadcrumb discreto */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-white/45">
        <Link href="/clientes" className="transition-colors hover:text-gray-800 dark:hover:text-white">
          Clientes
        </Link>
        <span>/</span>
        <span className="font-semibold text-gray-800 dark:text-white">Novo Cliente</span>
      </nav>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* SEÇÃO 1 — Dados Cadastrais */}
        <section className="provix-panel !p-6 sm:!p-7">
          <div className="mb-5 flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-white">
            <IoIdCardOutline size={18} className="text-gray-700 dark:text-white/80" />
            <h2>Dados Cadastrais</h2>
          </div>

          {/* Linha 1: Nome completo + CPF/CNPJ */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-8">
              <label className={lbl}>Nome completo *</label>
              <input
                required
                placeholder="Digite o nome completo"
                value={client.name}
                onChange={(e) => setClient({ ...client, name: e.target.value })}
                className={`${inp} uppercase`}
              />
            </div>

            <div className="md:col-span-4">
              <label className={lbl}>CPF/CNPJ</label>
              <div className="relative">
                <input
                  placeholder="000.000.000-00 ou 00.000.000/0000-00"
                  inputMode="numeric"
                  maxLength={18}
                  value={client.cpfCnpj}
                  onChange={(e) => handleCpfChange(e.target.value)}
                  className={`${inp} ${cnpjLoading ? 'pr-9' : ''}`}
                />
                {cnpjLoading && (
                  <IoSyncOutline
                    size={15}
                    className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-primary-ink"
                  />
                )}
              </div>
              {cnpjLoading && (
                <p className="mt-1.5 text-[11px] font-medium text-gray-500 dark:text-white/50">
                  Consultando CNPJ e preenchendo dados...
                </p>
              )}
              {!cnpjLoading && cnpjStatus && !cpfWarning && (
                <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <IoCheckmarkCircleOutline size={13} className="flex-shrink-0" />
                  <span>{cnpjStatus}</span>
                </p>
              )}
              {cpfWarning && (
                <div className="mt-2 flex gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-900 dark:bg-rose-950/30">
                  <IoAlertCircleOutline size={17} className="mt-0.5 flex-shrink-0 text-rose-600" />
                  <div className="min-w-0">
                    <p className="m-0 text-xs font-semibold text-rose-600 dark:text-rose-400">
                      CPF já cadastrado
                    </p>
                    <p className="m-0 mt-0.5 text-[11px] text-gray-600 dark:text-white/60">
                      Cliente: <strong>{cpfWarning.client_name}</strong> (ID #{cpfWarning.client_id})
                      {cpfWarning.contract_id && (
                        <>
                          {' '}
                          — Contrato <strong>#{cpfWarning.contract_id}</strong> (
                          {cpfWarning.contract_status === 'active'
                            ? 'Ativo'
                            : cpfWarning.contract_status}
                          )
                        </>
                      )}
                    </p>
                    <Link
                      href={`/clientes/${cpfWarning.client_id}`}
                      className="mt-1 inline-block text-[11px] font-semibold text-primary-ink hover:underline"
                    >
                      Ver cadastro existente
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Linha 2: Tipo de pessoa, RG, Data nascimento (+ Inscrição Estadual se PJ) */}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={lbl}>Tipo de pessoa</label>
              <select
                value={client.personType}
                onChange={(e) => {
                  const personType = e.target.value as PersonType;
                  setClient((c) => ({
                    ...c,
                    personType,
                    inscricaoEstadual: isPessoaJuridica(personType, c.cpfCnpj)
                      ? c.inscricaoEstadual
                      : '',
                  }));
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
                placeholder="Digite o RG"
                value={client.rg}
                onChange={(e) => setClient({ ...client, rg: e.target.value })}
                className={inp}
              />
            </div>

            <div>
              <label className={lbl}>Data nascimento</label>
              <input
                type="date"
                value={client.birthDate}
                onChange={(e) => setClient({ ...client, birthDate: e.target.value })}
                className={inp}
              />
            </div>

            {isPessoaJuridica(client.personType, client.cpfCnpj) && (
              <div>
                <label className={lbl}>Inscrição Estadual</label>
                <input
                  value={client.inscricaoEstadual}
                  onChange={(e) =>
                    setClient({
                      ...client,
                      inscricaoEstadual: e.target.value.replace(/\D/g, '').slice(0, 14),
                    })
                  }
                  className={inp}
                  inputMode="numeric"
                  placeholder="Somente números"
                />
              </div>
            )}
          </div>

          {/* Linha 3: E-mail, Telefone, WhatsApp */}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={lbl}>E-mail</label>
              <input
                type="email"
                placeholder="exemplo@email.com"
                value={client.email}
                onChange={(e) => setClient({ ...client, email: e.target.value })}
                className={inp}
              />
            </div>
            <div>
              <label className={lbl}>Telefone</label>
              <input
                placeholder="(00) 00000-0000"
                value={client.phone}
                onChange={(e) => setClient({ ...client, phone: e.target.value })}
                className={inp}
              />
            </div>
            <div>
              <label className={lbl}>WhatsApp</label>
              <input
                placeholder="(00) 00000-0000"
                value={client.whatsapp}
                onChange={(e) => setClient({ ...client, whatsapp: e.target.value })}
                className={inp}
              />
            </div>
          </div>

          {/* Divisor sutil para Endereço */}
          <div className="my-6 border-t border-black/[0.06] dark:border-white/[0.08]" />

          {/* Endereço — Linha 1: CEP (com botão Buscar interno) + Rua + Número */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-3">
              <label className={lbl}>CEP</label>
              <div className="relative flex items-center">
                <input
                  value={client.addressZip}
                  onChange={(e) =>
                    setClient({ ...client, addressZip: formatCepInput(e.target.value) })
                  }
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

            <div className="md:col-span-6">
              <label className={lbl}>Rua</label>
              <input
                value={client.addressStreet}
                onChange={(e) => setClient({ ...client, addressStreet: e.target.value })}
                className={`${inp} uppercase`}
              />
            </div>

            <div className="md:col-span-3">
              <label className={lbl}>Número</label>
              <input
                value={client.addressNumber}
                onChange={(e) => setClient({ ...client, addressNumber: e.target.value })}
                className={`${inp} uppercase`}
              />
            </div>
          </div>

          {/* Endereço — Linha 2: Complemento, Bairro, Cidade, Estado */}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
            <div>
              <label className={lbl}>Complemento</label>
              <input
                value={client.addressComplement}
                onChange={(e) => setClient({ ...client, addressComplement: e.target.value })}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className={lbl}>Bairro</label>
              <input
                value={client.addressNeighborhood}
                onChange={(e) => setClient({ ...client, addressNeighborhood: e.target.value })}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className={lbl}>Cidade</label>
              <input
                value={client.addressCity}
                onChange={(e) => setClient({ ...client, addressCity: e.target.value })}
                className={`${inp} uppercase`}
              />
            </div>
            <div>
              <label className={lbl}>Estado</label>
              <input
                value={client.addressState}
                onChange={(e) => setClient({ ...client, addressState: e.target.value })}
                maxLength={2}
                className={`${inp} uppercase`}
              />
            </div>
          </div>

          {/* Endereço — Linha 3: Código IBGE + Zona */}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-3">
              <label className={lbl}>Código IBGE</label>
              <input
                value={client.addressIbgeCode}
                readOnly
                placeholder="Preenchido pela busca de CEP"
                className={`${inp} !bg-[#F5F6F8] text-gray-500 dark:!bg-white/[0.03] dark:text-white/50`}
              />
            </div>
            <div className="md:col-span-3">
              <label className={lbl}>Zona</label>
              <select
                value={client.addressZone}
                onChange={(e) =>
                  setClient({ ...client, addressZone: e.target.value as AddressZone })
                }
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

          {/* Mapa integrado */}
          <div className="mt-5">
            <MapLocationPicker
              embedded
              addressQuery={buildMapAddressQuery({
                street: client.addressStreet,
                number: client.addressNumber,
                neighborhood: client.addressNeighborhood,
                city: client.addressCity,
                state: client.addressState,
              })}
              initialLat={client.addressLat ?? undefined}
              initialLng={client.addressLng ?? undefined}
              onChange={(lat, lng) =>
                setClient((c) => ({ ...c, addressLat: lat, addressLng: lng }))
              }
            />
          </div>
        </section>

        {/* SEÇÃO 2 — Contrato */}
        <section className="provix-panel !p-6 sm:!p-7">
          <div className="mb-4 flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-white">
            <IoDocumentTextOutline size={18} className="text-gray-700 dark:text-white/80" />
            <h2>Contrato</h2>
          </div>

          {/* Segmented control: Tipo de contrato */}
          <div className="mb-5 inline-flex flex-wrap gap-1 rounded-xl bg-[#F3F4F6] p-1 dark:bg-white/[0.06]">
            {['residencial', 'residencial_comodato', 'empresarial'].map((t) => {
              const active = contract.type === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setContract({ ...contract, type: t })}
                  className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-[#111215] text-white shadow-sm dark:bg-white dark:text-[#111215]'
                      : 'text-gray-600 hover:text-gray-900 dark:text-white/65 dark:hover:text-white'
                  }`}
                >
                  {t === 'residencial'
                    ? 'Residencial'
                    : t === 'residencial_comodato'
                      ? 'Residencial + Comodato'
                      : 'Empresarial'}
                </button>
              );
            })}
          </div>

          {/* Grid principal do contrato */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={lbl}>POP *</label>
              <select
                required
                value={contract.popId}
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
                value={contract.nasId}
                onChange={(e) => setContract({ ...contract, nasId: e.target.value })}
                disabled={!contract.popId}
                className={inp}
              >
                <option value="">
                  {contract.popId ? 'Selecione...' : 'Selecione um POP primeiro'}
                </option>
                {nasList.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="novo-cliente-plano" className={lbl}>
                Plano *
              </label>
              <PlanSearchSelect
                id="novo-cliente-plano"
                plans={plans}
                value={contract.servicePlanId}
                onChange={handlePlanChange}
                disabled={!contract.popId}
                required
                placeholder={contract.popId ? 'Selecione...' : 'Selecione um POP primeiro'}
                className={`${inp} disabled:opacity-60`}
              />
            </div>

            <div>
              <label className={lbl}>Login PPPoE *</label>
              <input
                required
                value={contract.pppoeUsername}
                onChange={(e) => setContract({ ...contract, pppoeUsername: e.target.value })}
                className={inp}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <PppoeLoginConflictAlert conflict={pppoeConflict} />
            </div>

            <div>
              <label className={lbl}>Senha PPPoE *</label>
              <div className="relative flex items-center">
                <input
                  required
                  data-case="preserve"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  value={contract.pppoePassword}
                  onChange={(e) => setContract({ ...contract, pppoePassword: e.target.value })}
                  className={`${inp} pr-24`}
                />
                <button
                  type="button"
                  onClick={() =>
                    setContract((c) => ({ ...c, pppoePassword: generateAlphanumericPassword(6) }))
                  }
                  className="absolute right-1.5 inline-flex items-center gap-1 rounded-full bg-[#111215] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#272930] dark:bg-white dark:text-[#111215]"
                  title="Gerar senha aleatória de 6 caracteres (letras e números)"
                >
                  <IoShuffleOutline size={13} />
                  Gerar
                </button>
              </div>
            </div>

            <div>
              <label className={lbl}>Senha da Central *</label>
              <div className="relative flex items-center">
                <input
                  required
                  data-case="preserve"
                  type={showPortalPassword ? 'text' : 'password'}
                  name="provix-central-access-code"
                  autoComplete="new-password"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  minLength={6}
                  maxLength={72}
                  value={contract.portalPassword}
                  onChange={(e) => setContract({ ...contract, portalPassword: e.target.value })}
                  className={`${inp} pr-32`}
                />
                <div className="absolute right-1.5 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowPortalPassword((v) => !v)}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-black/[0.05] hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-white"
                    aria-label={showPortalPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    title={showPortalPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPortalPassword ? (
                      <IoEyeOffOutline size={15} />
                    ) : (
                      <IoEyeOutline size={15} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContract((c) => ({
                        ...c,
                        portalPassword: generateAlphanumericPassword(6),
                      }));
                      setShowPortalPassword(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[#111215] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#272930] dark:bg-white dark:text-[#111215]"
                    title="Gerar senha aleatória de 6 caracteres (letras e números)"
                  >
                    <IoShuffleOutline size={13} />
                    Gerar
                  </button>
                </div>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-gray-400 dark:text-white/45">
                Mínimo 6 caracteres. O cliente entra na central com o CPF e esta senha.
              </p>
            </div>

            <div>
              <label className={lbl}>MAC Address</label>
              <input
                value={contract.macAddress}
                onChange={(e) => setContract({ ...contract, macAddress: e.target.value })}
                placeholder="AA:BB:CC:DD:EE:FF"
                className={inp}
              />
            </div>

            <div>
              <label className={lbl}>Valor (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={contract.price || ''}
                placeholder="0,00"
                onChange={(e) => setContract({ ...contract, price: +e.target.value })}
                className={inp}
              />
            </div>

            <div>
              <label className={lbl}>Portador</label>
              {paymentAccountsLoading ? (
                <div className="flex items-center gap-2 py-2.5 text-xs text-gray-500">
                  <IoSyncOutline size={14} className="animate-spin" />
                  Carregando contas...
                </div>
              ) : (
                <PaymentAccountSelect
                  value={paymentAccountId}
                  onChange={setPaymentAccountId}
                  className={inp}
                />
              )}
            </div>
          </div>

          {/* Linha Pagamento + Data início + Vencimento (calendário 7 cols) */}
          <div className="mt-5 grid grid-cols-1 items-start gap-5 md:grid-cols-3">
            <div>
              <label className={lbl}>Pagamento</label>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F3F4F6] p-1 dark:bg-white/[0.06]">
                {['boleto', 'carne'].map((m) => {
                  const active = contract.paymentMethod === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setContract({ ...contract, paymentMethod: m })}
                      className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                        active
                          ? 'bg-[#111215] text-white shadow-sm dark:bg-white dark:text-[#111215]'
                          : 'text-gray-600 hover:text-gray-900 dark:text-white/65 dark:hover:text-white'
                      }`}
                    >
                      {m === 'boleto' ? 'Boleto' : 'Carnê'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className={lbl}>Data início</label>
              <input
                type="date"
                value={contract.startDate}
                onChange={(e) => setContract({ ...contract, startDate: e.target.value })}
                className={inp}
              />
            </div>

            <div>
              <label className={lbl}>Vencimento</label>
              <div className="grid grid-cols-7 gap-1 pt-0.5">
                {dueDays.map((d) => {
                  const active = contract.dueDay === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setContract({ ...contract, dueDay: d })}
                      className={`flex h-8 w-full items-center justify-center rounded-lg text-xs font-semibold transition-colors tabular-nums ${
                        active
                          ? 'bg-[#111215] text-white shadow-sm dark:bg-white dark:text-[#111215]'
                          : 'text-gray-700 hover:bg-[#F3F4F6] dark:text-white/75 dark:hover:bg-white/10'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Comodato condicional */}
          {contract.type === 'residencial_comodato' && (
            <div className="mt-6 rounded-2xl border border-black/[0.06] bg-[#F9FAFB] p-5 dark:border-white/[0.08] dark:bg-white/[0.03]">
              <h3 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-gray-800 dark:text-white/85">
                Equipamento em Comodato
              </h3>
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
                <div>
                  <label className={lbl}>Tipo *</label>
                  <input
                    value={comodato.equipmentType}
                    onChange={(e) => setComodato({ ...comodato, equipmentType: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>Marca</label>
                  <input
                    value={comodato.brand}
                    onChange={(e) => setComodato({ ...comodato, brand: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>Modelo</label>
                  <input
                    value={comodato.model}
                    onChange={(e) => setComodato({ ...comodato, model: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>Nº Série</label>
                  <input
                    value={comodato.serialNumber}
                    onChange={(e) => setComodato({ ...comodato, serialNumber: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>MAC</label>
                  <input
                    value={comodato.macAddress}
                    onChange={(e) => setComodato({ ...comodato, macAddress: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>Entrega</label>
                  <input
                    type="date"
                    value={comodato.deliveredAt}
                    onChange={(e) => setComodato({ ...comodato, deliveredAt: e.target.value })}
                    className={inp}
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* SEÇÃO 3 — Classificação Anatel DICI + Instalação lado a lado */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <ContractDiciFields
              mode="create"
              className="h-full !mt-0"
              accessMedium={contract.accessMedium}
              accessTechnology={contract.accessTechnology}
              onChange={({ accessMedium, accessTechnology }) =>
                setContract((c) => ({ ...c, accessMedium, accessTechnology }))
              }
            />
          </div>

          <section className="provix-panel flex flex-col justify-start lg:col-span-5">
            <h2 className="text-[15px] font-bold text-gray-900 dark:text-white">Instalação</h2>

            <div className="mt-4 flex items-start gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={generateInstallationOccurrence}
                aria-label="Gerar Ocorrência de instalação"
                onClick={() => setGenerateInstallationOccurrence((prev) => !prev)}
                className={`relative mt-0.5 inline-flex h-5 w-9 flex-shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  generateInstallationOccurrence
                    ? 'bg-[#111215] dark:bg-primary'
                    : 'bg-gray-200 dark:bg-white/15'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    generateInstallationOccurrence ? 'translate-x-4' : 'translate-x-1'
                  }`}
                />
              </button>

              <div
                onClick={() => setGenerateInstallationOccurrence((prev) => !prev)}
                className="cursor-pointer select-none"
              >
                <span className="block text-[13px] font-semibold text-gray-900 dark:text-white">
                  Gerar Ocorrência de instalação?
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-gray-500 dark:text-white/50">
                  Será criada uma ocorrência do tipo Presencial para agendamento da instalação com técnico.
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Rodapé de ações alinhado à direita */}
        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={() => router.push('/clientes')}
            className="btn-neutral !px-5 !py-2.5 !text-xs font-semibold"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading || !!cpfWarning || !!pppoeConflict}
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
      </form>
    </div>
  );
}
