'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2, AlertCircle } from 'lucide-react';
import { createClient, checkClientCpf } from '@/lib/isp-api';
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
import { getServicePlansByPop } from '@/lib/isp-api';
import api from '@/lib/api';
import ContractDiciFields from '@/components/contracts/ContractDiciFields';
import PaymentAccountSelect, { usePaymentAccountSelection } from '@/components/contracts/PaymentAccountSelect';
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
  const [comodato, setComodato] = useState({ equipmentType: '', brand: '', model: '', serialNumber: '', macAddress: '', deliveredAt: '' });

  const { dueDays } = useAllowedDueDays();
  const pppoeConflict = usePppoeLoginCheck(contract.pppoeUsername);

  useEffect(() => {
    api.get('/isp/pops').then(r => setPops(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    setContract((c) => (dueDays.includes(c.dueDay) ? c : { ...c, dueDay: pickDefaultDueDay(dueDays) }));
  }, [dueDays]);

  const handlePopChange = async (popId: string) => {
    setContract(c => ({ ...c, popId, nasId: '', servicePlanId: '', price: 0 }));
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
    const plan = plans.find(p => String(p.id) === String(planId));
    setContract(c => ({ ...c, servicePlanId: planId, price: plan ? +plan.price : 0 }));
  };

  const handleCepSearch = async () => {
    const cep = client.addressZip.replace(/\D/g, '');
    if (cep.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      if (!d.erro) {
        setClient((c) => ({
          ...c,
          ...fieldsFromViaCep(d),
        }));
      }
    } catch {}
  };

  const handleCpfChange = (value: string) => {
    setClient((c) => {
      const next = { ...c, cpfCnpj: value };
      if (c.personType !== 'uso_proprio') {
        next.personType = inferPersonTypeFromDocument(value);
      }
      if (!isPessoaJuridica(next.personType, value)) next.inscricaoEstadual = '';
      return next;
    });
    clearTimeout(cpfCheckRef.current);

    const cpfClean = value.replace(/\D/g, '');
    if (cpfClean.length !== 11 && cpfClean.length !== 14) {
      setCpfWarning(null);
      return;
    }

    cpfCheckRef.current = setTimeout(async () => {
      try {
        const { data } = await checkClientCpf(cpfClean);
        setCpfWarning(data.exists ? data : null);
      } catch {
        setCpfWarning(null);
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
      // 1. Create client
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

      // 2. Create contract (backend creates OS + Mikrotik secret automatically)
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

  const inp = "w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none";

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo Cliente</h1>
      <form onSubmit={handleSubmit} className="max-w-4xl space-y-8">

        {/* SEÇÃO 1 — Dados cadastrais */}
        <section>
          <h2 className="text-lg font-semibold mb-4 text-primary">Dados Cadastrais</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2"><label className="block text-sm font-medium mb-1">Nome completo *</label><input required value={client.name} onChange={e => setClient({...client, name: e.target.value})} className={`${inp} uppercase`} /></div>
            <div>
              <label className="block text-sm font-medium mb-1">CPF/CNPJ</label>
              <input value={client.cpfCnpj} onChange={(e) => handleCpfChange(e.target.value)} className={inp} />
              {cpfWarning && (
                <div className="mt-1.5 flex gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/30">
                  <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-[#DC2626]" />
                  <div>
                    <p className="m-0 text-sm font-medium text-[#DC2626]">CPF ja cadastrado</p>
                    <p className="m-0 mt-1 text-xs text-gray-600 dark:text-gray-400">
                      Cliente: <strong>{cpfWarning.client_name}</strong> (ID #{cpfWarning.client_id})
                      {cpfWarning.contract_id && (
                        <>
                          {' '}
                          — Contrato <strong>#{cpfWarning.contract_id}</strong> (
                          {cpfWarning.contract_status === 'active' ? 'Ativo' : cpfWarning.contract_status})
                        </>
                      )}
                    </p>
                    <Link
                      href={`/clientes/${cpfWarning.client_id}`}
                      className="mt-1 inline-block text-xs text-[#F97316] hover:underline"
                    >
                      Ver cadastro existente
                    </Link>
                  </div>
                </div>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Tipo de pessoa</label>
              <select
                value={client.personType}
                onChange={(e) => {
                  const personType = e.target.value as PersonType;
                  setClient((c) => ({
                    ...c,
                    personType,
                    inscricaoEstadual: isPessoaJuridica(personType, c.cpfCnpj) ? c.inscricaoEstadual : '',
                  }));
                }}
                className={inp}
              >
                <option value="">Selecione...</option>
                {PERSON_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            {isPessoaJuridica(client.personType, client.cpfCnpj) && (
              <div>
                <label className="block text-sm font-medium mb-1">Inscricao Estadual</label>
                <input
                  value={client.inscricaoEstadual}
                  onChange={(e) => setClient({ ...client, inscricaoEstadual: e.target.value.replace(/\D/g, '').slice(0, 14) })}
                  className={inp}
                  inputMode="numeric"
                  placeholder="Somente numeros"
                />
              </div>
            )}
            <div><label className="block text-sm font-medium mb-1">RG</label><input value={client.rg} onChange={e => setClient({...client, rg: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Data nascimento</label><input type="date" value={client.birthDate} onChange={e => setClient({...client, birthDate: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">E-mail</label><input type="email" value={client.email} onChange={e => setClient({...client, email: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Telefone</label><input value={client.phone} onChange={e => setClient({...client, phone: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">WhatsApp</label><input value={client.whatsapp} onChange={e => setClient({...client, whatsapp: e.target.value})} className={inp} /></div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-4">
            <div><label className="block text-sm font-medium mb-1">CEP</label><div className="flex gap-1"><input value={client.addressZip} onChange={e => setClient({...client, addressZip: formatCepInput(e.target.value)})} inputMode="numeric" maxLength={9} placeholder="00000-000" className={inp} /><button type="button" onClick={handleCepSearch} className="px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded text-xs">Buscar</button></div></div>
            <div className="md:col-span-2"><label className="block text-sm font-medium mb-1">Rua</label><input value={client.addressStreet} onChange={e => setClient({...client, addressStreet: e.target.value})} className={`${inp} uppercase`} /></div>
            <div><label className="block text-sm font-medium mb-1">Número</label><input value={client.addressNumber} onChange={e => setClient({...client, addressNumber: e.target.value})} className={`${inp} uppercase`} /></div>
            <div><label className="block text-sm font-medium mb-1">Complemento</label><input value={client.addressComplement} onChange={e => setClient({...client, addressComplement: e.target.value})} className={`${inp} uppercase`} /></div>
            <div><label className="block text-sm font-medium mb-1">Bairro</label><input value={client.addressNeighborhood} onChange={e => setClient({...client, addressNeighborhood: e.target.value})} className={`${inp} uppercase`} /></div>
            <div><label className="block text-sm font-medium mb-1">Cidade</label><input value={client.addressCity} onChange={e => setClient({...client, addressCity: e.target.value})} className={`${inp} uppercase`} /></div>
            <div><label className="block text-sm font-medium mb-1">Estado</label><input value={client.addressState} onChange={e => setClient({...client, addressState: e.target.value})} maxLength={2} className={`${inp} uppercase`} /></div>
            <div>
              <label className="block text-sm font-medium mb-1">Codigo IBGE</label>
              <input value={client.addressIbgeCode} readOnly className={`${inp} bg-gray-50 dark:bg-gray-900`} placeholder="Preenchido pela busca de CEP" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Zona</label>
              <select
                value={client.addressZone}
                onChange={(e) => setClient({ ...client, addressZone: e.target.value as AddressZone })}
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
                street: client.addressStreet,
                number: client.addressNumber,
                neighborhood: client.addressNeighborhood,
                city: client.addressCity,
                state: client.addressState,
              })}
              initialLat={client.addressLat ?? undefined}
              initialLng={client.addressLng ?? undefined}
              onChange={(lat, lng) => setClient((c) => ({ ...c, addressLat: lat, addressLng: lng }))}
            />
          </div>
        </section>

        {/* SEÇÃO 2 — Contrato */}
        <section>
          <h2 className="text-lg font-semibold mb-4 text-primary">Contrato</h2>
          <div className="flex gap-2 mb-4">
            {['residencial', 'residencial_comodato', 'empresarial'].map(t => (
              <button key={t} type="button" onClick={() => setContract({...contract, type: t})} className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${contract.type === t ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                {t === 'residencial' ? 'Residencial' : t === 'residencial_comodato' ? 'Residencial + Comodato' : 'Empresarial'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div><label className="block text-sm font-medium mb-1">POP *</label><select required value={contract.popId} onChange={e => handlePopChange(e.target.value)} className={inp}><option value="">Selecione...</option>{pops.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            <div><label className="block text-sm font-medium mb-1">NAS *</label><select required value={contract.nasId} onChange={e => setContract({...contract, nasId: e.target.value})} disabled={!contract.popId} className={inp}><option value="">{contract.popId ? 'Selecione...' : 'Selecione um POP primeiro'}</option>{nasList.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}</select></div>
            <div>
              <label htmlFor="novo-cliente-plano" className="block text-sm font-medium mb-1">Plano *</label>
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
              <label className="block text-sm font-medium mb-1">Login PPPoE *</label>
              <input required value={contract.pppoeUsername} onChange={e => setContract({...contract, pppoeUsername: e.target.value})} className={inp} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              <PppoeLoginConflictAlert conflict={pppoeConflict} />
            </div>
            <div><label className="block text-sm font-medium mb-1">Senha PPPoE *</label><input required value={contract.pppoePassword} onChange={e => setContract({...contract, pppoePassword: e.target.value})} className={inp} /></div>
            <div>
              <label className="block text-sm font-medium mb-1">Senha da Central *</label>
              <input
                required
                type="password"
                name="provix-central-access-code"
                autoComplete="new-password"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                minLength={6}
                maxLength={72}
                value={contract.portalPassword}
                onChange={e => setContract({ ...contract, portalPassword: e.target.value })}
                className={inp}
              />
              <p className="mt-1 text-xs text-gray-500">Minimo 6 caracteres. O cliente entra na central com o CPF e esta senha.</p>
            </div>
            <div><label className="block text-sm font-medium mb-1">MAC Address</label><input value={contract.macAddress} onChange={e => setContract({...contract, macAddress: e.target.value})} placeholder="AA:BB:CC:DD:EE:FF" className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Valor (R$)</label><input type="number" step="0.01" min="0" value={contract.price || ''} placeholder="0,00" onChange={e => setContract({...contract, price: +e.target.value})} className={inp} /></div>
            <div>
              <label className="block text-sm font-medium mb-1">Portador</label>
              {paymentAccountsLoading ? (
                <div className="flex items-center gap-2 py-2 text-sm text-gray-500">
                  <Loader2 size={14} className="animate-spin" />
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
            <div><label className="block text-sm font-medium mb-1">Pagamento</label>
              <div className="flex gap-2 mt-1">{['boleto', 'carne'].map(m => <button key={m} type="button" onClick={() => setContract({...contract, paymentMethod: m})} className={`px-3 py-1.5 rounded text-xs font-medium ${contract.paymentMethod === m ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700'}`}>{m === 'boleto' ? 'Boleto' : 'Carnê'}</button>)}</div>
            </div>
            <div><label className="block text-sm font-medium mb-1">Vencimento</label>
              <div className="flex flex-wrap gap-1 mt-1">{dueDays.map(d => <button key={d} type="button" onClick={() => setContract({...contract, dueDay: d})} className={`px-3 py-1.5 rounded text-xs font-medium ${contract.dueDay === d ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700'}`}>{d}</button>)}</div>
            </div>
            <div><label className="block text-sm font-medium mb-1">Data início</label><input type="date" value={contract.startDate} onChange={e => setContract({...contract, startDate: e.target.value})} className={inp} /></div>
          </div>

          <ContractDiciFields
            mode="create"
            accessMedium={contract.accessMedium}
            accessTechnology={contract.accessTechnology}
            onChange={({ accessMedium, accessTechnology }) =>
              setContract((c) => ({ ...c, accessMedium, accessTechnology }))
            }
          />

          {contract.type === 'residencial_comodato' && (
            <div className="mt-4 p-4 border border-gray-200 dark:border-gray-700 rounded-lg">
              <h3 className="text-sm font-semibold mb-3">Equipamento em Comodato</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div><label className="block text-xs font-medium mb-1">Tipo *</label><input value={comodato.equipmentType} onChange={e => setComodato({...comodato, equipmentType: e.target.value})} className={inp} /></div>
                <div><label className="block text-xs font-medium mb-1">Marca</label><input value={comodato.brand} onChange={e => setComodato({...comodato, brand: e.target.value})} className={inp} /></div>
                <div><label className="block text-xs font-medium mb-1">Modelo</label><input value={comodato.model} onChange={e => setComodato({...comodato, model: e.target.value})} className={inp} /></div>
                <div><label className="block text-xs font-medium mb-1">Nº Série</label><input value={comodato.serialNumber} onChange={e => setComodato({...comodato, serialNumber: e.target.value})} className={inp} /></div>
                <div><label className="block text-xs font-medium mb-1">MAC</label><input value={comodato.macAddress} onChange={e => setComodato({...comodato, macAddress: e.target.value})} className={inp} /></div>
                <div><label className="block text-xs font-medium mb-1">Entrega</label><input type="date" value={comodato.deliveredAt} onChange={e => setComodato({...comodato, deliveredAt: e.target.value})} className={inp} /></div>
              </div>
            </div>
          )}
        </section>

        <section className="border border-gray-200 dark:border-gray-700 rounded-xl p-5">
          <h2 className="text-lg font-semibold mb-3 text-primary">Instalacao</h2>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={generateInstallationOccurrence}
              onChange={(e) => setGenerateInstallationOccurrence(e.target.checked)}
              className="mt-1"
            />
            <span>
              <span className="block text-sm font-medium">Gerar Ocorrencia de instalacao?</span>
              <span className="block text-xs text-gray-500 mt-1">
                Sera criada uma ocorrencia do tipo Presencial para agendamento da instalacao com tecnico
              </span>
            </span>
          </label>
        </section>

        <div className="flex gap-3 pt-4 border-t border-gray-200 dark:border-gray-700">
          <button type="button" onClick={() => router.push('/clientes')} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
          <button type="submit" disabled={loading || !!cpfWarning || !!pppoeConflict} className="px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
            {loading ? <><Loader2 size={14} className="animate-spin" />Salvando...</> : 'Salvar'}
          </button>
        </div>
      </form>
    </div>
  );
}
