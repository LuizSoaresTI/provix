'use client';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, FileText } from 'lucide-react';
import { getContracts } from '@/lib/isp-api';
import ContractStatusBadge from '@/components/contracts/ContractStatusBadge';

export default function ContratosPage() {
  const router = useRouter();
  const [contracts, setContracts] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const fetch = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = { page, limit: 15 };
      if (statusFilter) params.status = statusFilter;
      const { data } = await getContracts(params);
      setContracts(data.data); setTotal(data.total); setTotalPages(data.totalPages);
    } catch (e) {}
    setLoading(false);
  }, [page, statusFilter]);

  useEffect(() => { fetch(); }, [fetch]);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Contratos</h1>
        <button onClick={() => router.push('/contratos/novo')} className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium"><Plus size={16} />Novo Contrato</button>
      </div>
      <div className="mb-4">
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-md border border-border bg-background text-sm">
          <option value="">Todos</option><option value="active">Ativo</option><option value="suspended">Suspenso</option><option value="cancelled">Cancelado</option>
        </select>
      </div>
      <div className="border border-border rounded-lg bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-border bg-muted/50">
            <th className="text-left p-3 text-muted-foreground">Cliente</th><th className="text-left p-3 text-muted-foreground">Plano</th><th className="text-left p-3 text-muted-foreground">Preço</th><th className="text-left p-3 text-muted-foreground">Venc.</th><th className="text-left p-3 text-muted-foreground">PPPoE</th><th className="text-left p-3 text-muted-foreground">Status</th>
          </tr></thead>
          <tbody>
            {loading ? Array.from({length:5}).map((_,i) => <tr key={i} className="border-b border-border"><td colSpan={6} className="p-3"><div className="h-4 bg-muted rounded animate-pulse"></div></td></tr>) :
            contracts.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-muted-foreground"><FileText size={40} className="mx-auto mb-2 opacity-50" />Nenhum contrato</td></tr> :
            contracts.map(c => (
              <tr key={c.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                <td className="p-3 font-medium">{c.client_name || '-'}</td>
                <td className="p-3">{c.plan_name || '-'}</td>
                <td className="p-3">R$ {(+c.price).toFixed(2)}</td>
                <td className="p-3">Dia {c.due_day}</td>
                <td className="p-3 font-mono text-xs">{c.pppoe_username || '-'}</td>
                <td className="p-3"><ContractStatusBadge status={c.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && <div className="flex justify-end mt-4 gap-1">{Array.from({length:totalPages},(_,i) => <button key={i} onClick={() => setPage(i+1)} className={`px-3 py-1 rounded text-sm ${page===i+1?'bg-primary text-white':'bg-muted hover:bg-accent'}`}>{i+1}</button>)}</div>}
    </div>
  );
}
