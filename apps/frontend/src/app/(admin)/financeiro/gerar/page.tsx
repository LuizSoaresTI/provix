'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Info, Loader2, Search, X } from 'lucide-react';
import { generateInvoice, generateBatch } from '@/lib/invoices-api';
import { getContracts } from '@/lib/isp-api';
import { GATEWAY_TYPE_LABELS, type GatewayAccountType } from '@/lib/gateway-accounts';

const fmtContractGateway = (gateway?: string | null) => {
  if (!gateway) return 'Portador nao definido';
  return GATEWAY_TYPE_LABELS[gateway as GatewayAccountType] || gateway.toUpperCase();
};

type ContractOption = {
  id: number | string;
  client_name?: string;
  plan_name?: string;
  price?: number | string;
  gateway?: string | null;
  cpf_cnpj?: string;
};

const fmtContractOption = (c: ContractOption) =>
  `#${c.id} — ${c.client_name || 'Cliente'} — ${c.plan_name || 'Plano'} — R$ ${c.price} — ${fmtContractGateway(c.gateway)}`;

export default function GerarFaturaPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'individual' | 'batch'>('individual');
  const [form, setForm] = useState({ contractId: '', referenceMonth: '', discount: 0, notes: '' });
  const [manualBilling, setManualBilling] = useState(false);
  const [manualAmount, setManualAmount] = useState('');
  const [manualDueDate, setManualDueDate] = useState('');
  const [batchMonth, setBatchMonth] = useState('');
  const [result, setResult] = useState<any>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ContractOption[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedContract, setSelectedContract] = useState<ContractOption | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const runSearch = useCallback((value: string) => {
    setSearchQuery(value);
    clearTimeout(debounceRef.current);

    if (value.trim().length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchOpen(value.trim().length > 0);
      return;
    }

    setSearchLoading(true);
    setSearchOpen(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const { data } = await getContracts({
          status: 'active',
          search: value.trim(),
          limit: 20,
        });
        setSearchResults(data?.data || []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 300);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const selectContract = (c: ContractOption) => {
    setSelectedContract(c);
    setForm((prev) => ({ ...prev, contractId: String(c.id) }));
    setSearchQuery('');
    setSearchResults([]);
    setSearchOpen(false);
  };

  const clearContract = () => {
    setSelectedContract(null);
    setForm((prev) => ({ ...prev, contractId: '' }));
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.contractId) {
      alert('Selecione um contrato pela busca de cliente.');
      return;
    }

    if (manualBilling) {
      const amountValue = Number(manualAmount);
      if (!manualAmount || Number.isNaN(amountValue) || amountValue <= 0) {
        alert('Informe o valor (R$) para geracao manual.');
        return;
      }
      if (!manualDueDate) {
        alert('Informe o vencimento para geracao manual.');
        return;
      }
    }

    setLoading(true);
    const payload: Record<string, unknown> = { ...form };
    if (manualBilling) {
      payload.amount = Number(manualAmount);
      payload.dueDate = manualDueDate;
    }

    try {
      const res = await generateInvoice(payload);
      const invoiceId = res.data?.id;
      if (invoiceId) {
        router.push(`/financeiro/${invoiceId}`);
      } else {
        router.push('/financeiro');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro');
      setLoading(false);
    }
  };

  const handleBatch = async () => {
    if (!batchMonth) return;
    setLoading(true);
    try { const r = await generateBatch(batchMonth); setResult(r.data); } catch (err: any) { alert(err.response?.data?.message || 'Erro'); }
    setLoading(false);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Gerar Faturas</h1>
      <div className="flex gap-3 mb-6">
        <button onClick={() => setMode('individual')} className={`px-4 py-2 rounded-md text-sm font-medium ${mode === 'individual' ? 'bg-primary text-white' : 'border border-border hover:bg-accent'}`}>Individual</button>
        <button onClick={() => setMode('batch')} className={`px-4 py-2 rounded-md text-sm font-medium ${mode === 'batch' ? 'bg-primary text-white' : 'border border-border hover:bg-accent'}`}>Em Lote</button>
      </div>

      {mode === 'individual' ? (
        <form onSubmit={handleGenerate} className="max-w-xl space-y-4">
          <div ref={searchBoxRef} className="relative">
            <label className="block text-sm font-medium mb-1">Cliente / Contrato *</label>

            {selectedContract ? (
              <div className="flex items-start gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm">
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{selectedContract.client_name || 'Cliente'}</p>
                  <p className="text-xs text-gray-500 mt-0.5 break-words">{fmtContractOption(selectedContract)}</p>
                </div>
                <button
                  type="button"
                  onClick={clearContract}
                  className="p-1 rounded hover:bg-accent text-gray-500 shrink-0"
                  title="Trocar cliente"
                >
                  <X size={16} />
                </button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => runSearch(e.target.value)}
                    onFocus={() => {
                      if (searchQuery.trim().length >= 2 || searchResults.length > 0) setSearchOpen(true);
                    }}
                    placeholder="Buscar por nome, CPF/CNPJ ou N do contrato..."
                    className="w-full pl-9 pr-3 py-2 rounded-md border border-border bg-background text-sm"
                    autoComplete="off"
                  />
                  {searchLoading && (
                    <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />
                  )}
                </div>
                {searchOpen && (
                  <div className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto rounded-md border border-border bg-white dark:bg-[#111111] shadow-lg">
                    {searchQuery.trim().length < 2 ? (
                      <p className="px-3 py-2 text-xs text-gray-500">Digite ao menos 2 caracteres</p>
                    ) : searchLoading ? (
                      <p className="px-3 py-2 text-xs text-gray-500">Buscando...</p>
                    ) : searchResults.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-gray-500">Nenhum contrato ativo encontrado</p>
                    ) : (
                      searchResults.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => selectContract(c)}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800/60 border-b border-gray-100 dark:border-gray-800 last:border-0"
                        >
                          <span className="font-medium">{c.client_name || 'Cliente'}</span>
                          <span className="block text-xs text-gray-500 mt-0.5">
                            #{c.id} — {c.plan_name || 'Plano'} — R$ {c.price} — {fmtContractGateway(c.gateway)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </>
            )}

            <input type="hidden" required value={form.contractId} readOnly />

            {selectedContract?.gateway && (
              <p className="mt-1 text-xs text-gray-500">
                Portador deste contrato: <strong>{fmtContractGateway(selectedContract.gateway)}</strong>
                {selectedContract.gateway === 'internal' && manualBilling && (
                  <span className="text-amber-600 dark:text-amber-400">
                    {' '}
                    — boleto avulso bancario (Sicoob/Efi/Asaas) exige contrato com portador bancario, nao Cobranca Interna.
                  </span>
                )}
              </p>
            )}
          </div>
          <div><label className="block text-sm font-medium mb-1">Mês de referência *</label><input type="month" required value={form.referenceMonth} onChange={e => setForm({...form, referenceMonth: e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm" /></div>
          <div className="flex items-start gap-2">
            <input
              id="manual-billing"
              type="checkbox"
              checked={manualBilling}
              onChange={e => {
                setManualBilling(e.target.checked);
                if (!e.target.checked) {
                  setManualAmount('');
                  setManualDueDate('');
                }
              }}
              className="mt-1 h-4 w-4 rounded border-border"
            />
            <label htmlFor="manual-billing" className="text-sm font-medium leading-snug">
              Definir valor e vencimento manualmente (boleto avulso retroativo)
            </label>
          </div>
          {manualBilling && (
            <div className="space-y-4 border border-border rounded-lg p-4 bg-card">
              <div>
                <label className="block text-sm font-medium mb-1">Valor (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required={manualBilling}
                  value={manualAmount}
                  onChange={e => setManualAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Vencimento *</label>
                <input
                  type="date"
                  required={manualBilling}
                  value={manualDueDate}
                  onChange={e => setManualDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
                />
              </div>
              <p className="text-xs text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 rounded-lg p-3 flex gap-2">
                <Info size={14} className="shrink-0 mt-0.5" />
                <span>
                  O valor e vencimento serao usados exatamente como informados, sem calculo automatico do plano.
                  Alguns bancos podem rejeitar boletos com vencimento no passado na hora de emitir — neste caso,
                  ajuste o vencimento e tente novamente.
                </span>
              </p>
            </div>
          )}
          <div><label className="block text-sm font-medium mb-1">Desconto (R$)</label><input type="number" step="0.01" min="0" value={form.discount} onChange={e => setForm({...form, discount: +e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm" /></div>
          <div><label className="block text-sm font-medium mb-1">Observações</label><textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm" /></div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => router.push('/financeiro')} className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent">Cancelar</button>
            <button type="submit" disabled={loading || !form.contractId} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Gerar Fatura</button>
          </div>
        </form>
      ) : (
        <div className="max-w-md space-y-4">
          <div><label className="block text-sm font-medium mb-1">Mês de referência *</label><input type="month" value={batchMonth} onChange={e => setBatchMonth(e.target.value)} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm" /></div>
          <button onClick={handleBatch} disabled={loading || !batchMonth} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Gerar em Lote</button>
          {result && <div className="border border-border rounded-lg p-4 bg-card text-sm space-y-1">
            <p className="text-green-500">{result.generated} fatura(s) gerada(s)</p>
            <p className="text-amber-500">{result.skipped} já existiam (ignoradas)</p>
            {result.errors > 0 && <p className="text-red-500">{result.errors} erro(s)</p>}
          </div>}
        </div>
      )}
    </div>
  );
}
