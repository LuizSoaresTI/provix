'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createContract, getClient, getClients, getServicePlansByPop, getPops } from '@/lib/isp-api';
import api from '@/lib/api';
import ContractDiciFields from '@/components/contracts/ContractDiciFields';
import ContractInstallAddressSection from '@/components/contracts/ContractInstallAddressSection';
import type { AccessMedium } from '@/lib/contract-dici';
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

export default function NovoContratoPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const presetClientId = searchParams.get('clientId') || '';
  const [loading, setLoading] = useState(false);
  const [clients, setClients] = useState<any[]>([]);
  const [clientName, setClientName] = useState('');
  const [plans, setPlans] = useState<any[]>([]);
  const [pops, setPops] = useState<any[]>([]);
  const [nasList, setNasList] = useState<any[]>([]);
  const [form, setForm] = useState({
    clientId: searchParams.get('clientId') || '',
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
    getPops().then(r => setPops(r.data)).catch(() => {});
    if (presetClientId) {
      getClient(presetClientId)
        .then(r => setClientName(r.data?.name || ''))
        .catch(() => setClientName(''));
      return;
    }
    getClients({ limit: 200 }).then(r => setClients(r.data.data)).catch(() => {});
  }, [presetClientId]);

  const findPlan = (planId: string) => plans.find(p => String(p.id) === String(planId));

  const handlePlanChange = (planId: string) => {
    const plan = findPlan(planId);
    setForm(f => ({ ...f, servicePlanId: planId, price: plan ? +plan.price : 0 }));
  };

  const handlePopChange = async (popId: string) => {
    setForm(f => ({ ...f, popId, nasId: '', servicePlanId: '', price: 0 }));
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

  const selectClass = 'w-full px-3 py-2 rounded-md border border-border bg-background text-sm';
  const inputClass = 'w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  const set = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo Contrato</h1>
      <form onSubmit={handleSubmit} className="max-w-4xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Cliente *</label>
            {presetClientId ? (
              <input
                type="text"
                readOnly
                value={clientName}
                placeholder="Carregando cliente..."
                className={`${inputClass} bg-gray-50 dark:bg-gray-900 cursor-not-allowed`}
              />
            ) : (
              <select required value={form.clientId} onChange={e => set('clientId', e.target.value)} className={selectClass}>
                <option value="">Selecione...</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
          </div>
          <div><label className="block text-sm font-medium mb-1">POP *</label><select required value={form.popId} onChange={e => handlePopChange(e.target.value)} className={selectClass}><option value="">Selecione...</option>{pops.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div><label className="block text-sm font-medium mb-1">NAS *</label><select required value={form.nasId} onChange={e => set('nasId', e.target.value)} disabled={!form.popId} className={selectClass}><option value="">{form.popId ? 'Selecione...' : 'Selecione um POP primeiro'}</option>{nasList.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}</select></div>
          <div>
            <label className="block text-sm font-medium mb-1">Plano *</label>
            <select
              required
              value={form.servicePlanId}
              onChange={e => handlePlanChange(e.target.value)}
              disabled={!form.popId}
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm disabled:opacity-60"
            >
              <option value="">{form.popId ? 'Selecione...' : 'Selecione um POP primeiro'}</option>
              {plans.map(p => <option key={p.id} value={p.id}>{p.name} - R${(+p.price).toFixed(2)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Valor (R$)</label>
            <input
              type="text"
              readOnly
              value={form.servicePlanId ? (+form.price).toFixed(2) : ''}
              placeholder="Selecione um plano"
              className={`${inputClass} bg-gray-50 dark:bg-gray-900 cursor-not-allowed`}
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Vencimento *</label>
            <select required value={form.dueDay} onChange={e => set('dueDay', +e.target.value)} className={selectClass}>
              <option value="">Selecione...</option>
              {dueDayOptions.map(d => <option key={d} value={d}>Dia {d}</option>)}
            </select>
          </div>
          <div><label className="block text-sm font-medium mb-1">Data Inicio *</label><input type="date" required value={form.startDate} onChange={e => set('startDate', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">Data Fim</label><input type="date" value={form.endDate} onChange={e => set('endDate', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div>
            <label className="block text-sm font-medium mb-1">PPPoE Username</label>
            <input value={form.pppoeUsername} onChange={e => set('pppoeUsername', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
            <PppoeLoginConflictAlert conflict={pppoeConflict} />
          </div>
          <div><label className="block text-sm font-medium mb-1">PPPoE Password</label><input value={form.pppoePassword} onChange={e => set('pppoePassword', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">IP Address</label><input value={form.ipAddress} onChange={e => set('ipAddress', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
          <div><label className="block text-sm font-medium mb-1">MAC Address</label><input value={form.macAddress} onChange={e => set('macAddress', e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        </div>
        <ContractDiciFields
          mode="create"
          accessMedium={form.accessMedium}
          accessTechnology={form.accessTechnology}
          onChange={({ accessMedium, accessTechnology }) =>
            setForm((f) => ({ ...f, accessMedium, accessTechnology }))
          }
        />
        <ContractInstallAddressSection
          value={installAddress}
          onChange={setInstallAddress}
          inputClass={inputClass}
        />
        <div><label className="block text-sm font-medium mb-1">Observacoes</label><textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm focus:ring-2 focus:ring-primary focus:outline-none" /></div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => router.push('/contratos')} className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent">Cancelar</button>
          <button type="submit" disabled={loading || !!pppoeConflict} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Salvar</button>
        </div>
      </form>
    </div>
  );
}
