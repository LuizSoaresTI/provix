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
      <div className="provix-table-wrap">
        <div className="p-4">
          <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-md border border-border bg-background text-sm">
            <option value="">Todos</option><option value="active">Ativo</option><option value="suspended">Suspenso</option><option value="cancelled">Cancelado</option>
          </select>
        </div>
        <table className="provix-table">
          <thead><tr>
            <th>Cliente</th><th>Plano</th><th>Preço</th><th>Venc.</th><th>PPPoE</th><th>Status</th>
          </tr></thead>
          <tbody>
            {loading ? Array.from({length:5}).map((_,i) => <tr key={i}><td colSpan={6} className="p-3"><div className="h-4 bg-muted rounded animate-pulse"></div></td></tr>) :
            contracts.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-muted-foreground"><FileText size={40} className="mx-auto mb-2 opacity-50" />Nenhum contrato</td></tr> :
            contracts.map(c => (
              <tr key={c.id}>
                <td className="font-medium">{c.client_name || '-'}</td>
                <td>{c.plan_name || '-'}</td>
                <td>R$ {(+c.price).toFixed(2)}</td>
                <td>Dia {c.due_day}</td>
                <td className="font-mono text-xs">{c.pppoe_username || '-'}</td>
                <td><ContractStatusBadge status={c.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && <div className="flex justify-end mt-4 gap-1">{Array.from({length:totalPages},(_,i) => <button key={i} onClick={() => setPage(i+1)} className={`px-3 py-1 rounded text-sm ${page===i+1?'bg-primary text-white':'bg-muted hover:bg-accent'}`}>{i+1}</button>)}</div>}
    </div>
  );
}
