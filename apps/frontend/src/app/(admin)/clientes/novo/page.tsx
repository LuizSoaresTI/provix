'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createClient } from '@/lib/isp-api';
import { createContract, getContracts } from '@/lib/isp-api';
import { getServicePlans, getPops } from '@/lib/isp-api';
import api from '@/lib/api';

export default function NovoClientePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [plans, setPlans] = useState<any[]>([]);
  const [pops, setPops] = useState<any[]>([]);
  const [nasList, setNasList] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<any[]>([]);

  // Client fields
  const [client, setClient] = useState({ name: '', cpfCnpj: '', rg: '', email: '', phone: '', whatsapp: '', birthDate: '', addressStreet: '', addressNumber: '', addressComplement: '', addressNeighborhood: '', addressCity: '', addressState: '', addressZip: '', notes: '' });

  // Contract fields
  const [contract, setContract] = useState({ type: 'residencial', popId: '', nasId: '', servicePlanId: '', pppoeUsername: '', pppoePassword: '', macAddress: '', price: 0, portador: '', paymentMethod: 'boleto', dueDay: 10, startDate: new Date().toISOString().split('T')[0], installationAddress: '', billingAddress: '' });

  // OS fields
  const [os, setOs] = useState({ technicianId: '', technicianName: '', scheduledAt: '', notes: '' });

  // Comodato
  const [comodato, setComodato] = useState({ equipmentType: '', brand: '', model: '', serialNumber: '', macAddress: '', deliveredAt: '' });

  useEffect(() => {
    getServicePlans().then(r => setPlans(r.data)).catch(() => {});
    api.get('/isp/pops').then(r => setPops(r.data)).catch(() => {});
    api.get('/isp/clients/technicians').then(r => setTechnicians(r.data)).catch(() => {});
  }, []);

  const handlePopChange = async (popId: string) => {
    setContract(c => ({ ...c, popId, nasId: '' }));
    if (popId) {
      try { const r = await api.get(`/isp/nas/by-pop/${popId}`); setNasList(r.data); } catch { setNasList([]); }
    } else { setNasList([]); }
  };

  const handlePlanChange = (planId: string) => {
    const plan = plans.find(p => p.id === planId);
    setContract(c => ({ ...c, servicePlanId: planId, price: plan?.price || 0 }));
  };

  const handleCepSearch = async () => {
    const cep = client.addressZip.replace(/\D/g, '');
    if (cep.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      if (!d.erro) setClient(c => ({ ...c, addressStreet: d.logradouro || '', addressNeighborhood: d.bairro || '', addressCity: d.localidade || '', addressState: d.uf || '' }));
    } catch {}
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      // 1. Create client
      const clientRes = await createClient(client);
      const clientId = clientRes.data.id;

      // 2. Create contract (backend creates OS + Mikrotik secret automatically)
      const contractData: any = {
        ...contract,
        clientId,
        technicianId: os.technicianId || undefined,
        technicianName: os.technicianName || undefined,
        scheduledAt: os.scheduledAt || undefined,
        osNotes: os.notes || undefined,
      };
      if (contract.type === 'residencial_comodato') contractData.comodato = comodato;

      await api.post('/isp/contracts', contractData);
      router.push(`/clientes/${clientId}`);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao cadastrar');
      setLoading(false);
    }
  };

  const dueDays = [5, 10, 15, 20, 30];
  const inp = "w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none";

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo Cliente</h1>
      <form onSubmit={handleSubmit} className="max-w-4xl space-y-8">

        {/* SEÇÃO 1 — Dados cadastrais */}
        <section>
          <h2 className="text-lg font-semibold mb-4 text-primary">Dados Cadastrais</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2"><label className="block text-sm font-medium mb-1">Nome completo *</label><input required value={client.name} onChange={e => setClient({...client, name: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">CPF/CNPJ</label><input value={client.cpfCnpj} onChange={e => setClient({...client, cpfCnpj: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">RG</label><input value={client.rg} onChange={e => setClient({...client, rg: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Data nascimento</label><input type="date" value={client.birthDate} onChange={e => setClient({...client, birthDate: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">E-mail</label><input type="email" value={client.email} onChange={e => setClient({...client, email: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Telefone</label><input value={client.phone} onChange={e => setClient({...client, phone: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">WhatsApp</label><input value={client.whatsapp} onChange={e => setClient({...client, whatsapp: e.target.value})} className={inp} /></div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-4">
            <div><label className="block text-sm font-medium mb-1">CEP</label><div className="flex gap-1"><input value={client.addressZip} onChange={e => setClient({...client, addressZip: e.target.value})} className={inp} /><button type="button" onClick={handleCepSearch} className="px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded text-xs">Buscar</button></div></div>
            <div className="md:col-span-2"><label className="block text-sm font-medium mb-1">Rua</label><input value={client.addressStreet} onChange={e => setClient({...client, addressStreet: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Número</label><input value={client.addressNumber} onChange={e => setClient({...client, addressNumber: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Complemento</label><input value={client.addressComplement} onChange={e => setClient({...client, addressComplement: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Bairro</label><input value={client.addressNeighborhood} onChange={e => setClient({...client, addressNeighborhood: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Cidade</label><input value={client.addressCity} onChange={e => setClient({...client, addressCity: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Estado</label><input value={client.addressState} onChange={e => setClient({...client, addressState: e.target.value})} maxLength={2} className={inp} /></div>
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
            <div><label className="block text-sm font-medium mb-1">POP *</label><select value={contract.popId} onChange={e => handlePopChange(e.target.value)} className={inp}><option value="">Selecione...</option>{pops.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            <div><label className="block text-sm font-medium mb-1">NAS *</label><select value={contract.nasId} onChange={e => setContract({...contract, nasId: e.target.value})} disabled={!contract.popId} className={inp}><option value="">{contract.popId ? 'Selecione...' : 'Selecione um POP primeiro'}</option>{nasList.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}</select></div>
            <div><label className="block text-sm font-medium mb-1">Plano *</label><select required value={contract.servicePlanId} onChange={e => handlePlanChange(e.target.value)} className={inp}><option value="">Selecione...</option>{plans.map(p => <option key={p.id} value={p.id}>{p.name} — {p.download_mbps}/{p.upload_mbps} Mbps</option>)}</select></div>
            <div><label className="block text-sm font-medium mb-1">Login PPPoE *</label><input required value={contract.pppoeUsername} onChange={e => setContract({...contract, pppoeUsername: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Senha PPPoE *</label><input required value={contract.pppoePassword} onChange={e => setContract({...contract, pppoePassword: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">MAC Address</label><input value={contract.macAddress} onChange={e => setContract({...contract, macAddress: e.target.value})} placeholder="AA:BB:CC:DD:EE:FF" className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Valor (R$)</label><input type="number" step="0.01" min="0" value={contract.price} onChange={e => setContract({...contract, price: +e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Portador</label><input value={contract.portador} onChange={e => setContract({...contract, portador: e.target.value})} className={inp} /></div>
            <div><label className="block text-sm font-medium mb-1">Pagamento</label>
              <div className="flex gap-2 mt-1">{['boleto', 'carne'].map(m => <button key={m} type="button" onClick={() => setContract({...contract, paymentMethod: m})} className={`px-3 py-1.5 rounded text-xs font-medium ${contract.paymentMethod === m ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700'}`}>{m === 'boleto' ? 'Boleto' : 'Carnê'}</button>)}</div>
            </div>
            <div><label className="block text-sm font-medium mb-1">Vencimento</label>
              <div className="flex gap-1 mt-1">{dueDays.map(d => <button key={d} type="button" onClick={() => setContract({...contract, dueDay: d})} className={`px-3 py-1.5 rounded text-xs font-medium ${contract.dueDay === d ? 'bg-[#DC2626] text-white' : 'border border-gray-200 dark:border-gray-700'}`}>{d}</button>)}</div>
            </div>
            <div><label className="block text-sm font-medium mb-1">Data início</label><input type="date" value={contract.startDate} onChange={e => setContract({...contract, startDate: e.target.value})} className={inp} /></div>
          </div>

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

        {/* SEÇÃO 3 — OS */}
        <section>
          <h2 className="text-lg font-semibold mb-4 text-primary">Ordem de Serviço de Instalação</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label className="block text-sm font-medium mb-1">Técnico *</label><select value={os.technicianId} onChange={e => { const t = technicians.find((x: any) => x.id === e.target.value); setOs({...os, technicianId: e.target.value, technicianName: t?.name || ''}); }} className={inp}><option value="">Selecione...</option>{technicians.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
            <div><label className="block text-sm font-medium mb-1">Data agendada *</label><input type="datetime-local" value={os.scheduledAt} onChange={e => setOs({...os, scheduledAt: e.target.value})} className={inp} /></div>
            <div className="md:col-span-2"><label className="block text-sm font-medium mb-1">Observações</label><textarea value={os.notes} onChange={e => setOs({...os, notes: e.target.value})} rows={2} className={inp} /></div>
          </div>
        </section>

        <div className="flex gap-3 pt-4 border-t border-gray-200 dark:border-gray-700">
          <button type="button" onClick={() => router.push('/clientes')} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
          <button type="submit" disabled={loading} className="px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2">
            {loading ? <><Loader2 size={14} className="animate-spin" />Salvando...</> : 'Salvar e gerar OS de instalação →'}
          </button>
        </div>
      </form>
    </div>
  );
}
