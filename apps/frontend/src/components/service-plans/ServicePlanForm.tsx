'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import api, { getNfcomGruposFiscais, vincularGrupoFiscalPlano } from '@/lib/api';
import { getPops } from '@/lib/isp-api';
import { buildMikrotikRateLimitPreview } from '@/lib/mikrotik-rate-limit';

interface Props {
  mode: 'create' | 'edit';
  planId?: string;
}

export default function ServicePlanForm({ mode, planId }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [gruposFiscais, setGruposFiscais] = useState<{ id: number; nome: string }[]>([]);
  const [nfcomGrupoFiscalId, setNfcomGrupoFiscalId] = useState<string>('');
  const [pops, setPops] = useState<{ id: number; name: string }[]>([]);
  const [popIds, setPopIds] = useState<number[]>([]);
  const [form, setForm] = useState({ name: '', description: '', downloadMbps: 100, uploadMbps: 50, price: 0, mikrotikProfile: '', promoEnabled: false, promoPrice: 0, promoMonths: 3, earlyPaymentDiscount: 0 });

  useEffect(() => {
    getPops()
      .then((r) => setPops(Array.isArray(r.data) ? r.data : []))
      .catch(() => setPops([]));
  }, []);

  useEffect(() => {
    getNfcomGruposFiscais()
      .then((r) => setGruposFiscais(Array.isArray(r.data) ? r.data : []))
      .catch(() => setGruposFiscais([]));
  }, []);

  useEffect(() => {
    if (mode === 'edit' && planId) {
      api.get(`/isp/service-plans/${planId}`).then(r => {
        const p = r.data;
        setForm({ name: p.name, description: p.description || '', downloadMbps: p.download_mbps, uploadMbps: p.upload_mbps, price: +p.price, mikrotikProfile: p.mikrotik_profile || '', promoEnabled: !!p.promo_enabled, promoPrice: +p.promo_price || 0, promoMonths: p.promo_months || 3, earlyPaymentDiscount: +p.early_payment_discount || 0 });
        setPopIds(Array.isArray(p.pop_ids) ? p.pop_ids.map((id: number) => Number(id)) : []);
        setNfcomGrupoFiscalId(p.nfcom_grupo_fiscal_id ? String(p.nfcom_grupo_fiscal_id) : '');
      }).catch(() => {});
    }
  }, [mode, planId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true);
    try {
      if (mode === 'create') await api.post('/isp/service-plans', { ...form, popIds });
      else {
        await api.patch(`/isp/service-plans/${planId}`, { ...form, popIds });
        const grupoId = nfcomGrupoFiscalId ? Number(nfcomGrupoFiscalId) : null;
        await vincularGrupoFiscalPlano(Number(planId), grupoId);
      }
      router.push('/configuracoes/planos');
    } catch (err: any) { alert(err.response?.data?.message || 'Erro'); setLoading(false); }
  };

  const inp = "w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <section>
        <h2 className="text-sm font-semibold text-primary mb-3">Dados do Plano</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2"><label className="block text-sm font-medium mb-1">Nome do plano *</label><input required value={form.name} onChange={e => setForm({...form, name: e.target.value})} className={inp} /></div>
          <div className="md:col-span-2"><label className="block text-sm font-medium mb-1">Descrição</label><input value={form.description} onChange={e => setForm({...form, description: e.target.value})} className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Upload (Mbps) *</label><input type="number" min="0" required value={form.uploadMbps} onChange={e => setForm({...form, uploadMbps: +e.target.value})} className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Download (Mbps) *</label><input type="number" min="0" required value={form.downloadMbps} onChange={e => setForm({...form, downloadMbps: +e.target.value})} className={inp} /></div>
          <div className="md:col-span-2 rounded-lg border border-orange-200 dark:border-orange-800/60 bg-orange-50 dark:bg-orange-950/20 px-3 py-2.5 text-sm">
            <p className="text-gray-800 dark:text-gray-200">
              <span className="font-medium">Mikrotik (apos sincronizar):</span>{' '}
              <code className="font-mono text-[#DC2626] dark:text-orange-400">
                rate-limit=&quot;{buildMikrotikRateLimitPreview(form.downloadMbps, form.uploadMbps)}&quot;
              </code>
            </p>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
              Ordem no Mikrotik: upload ({form.uploadMbps}M) / download ({form.downloadMbps}M) — mesmo padrao do profile PPPoE (ex.: 300M/550M).
            </p>
          </div>
          <div><label className="block text-sm font-medium mb-1">Valor mensal (R$) *</label><input type="number" step="0.01" min="0" required value={form.price} onChange={e => setForm({...form, price: +e.target.value})} className={inp} /></div>
          <div>
            <label className="block text-sm font-medium mb-1">Desconto ate o vencimento (R$)</label>
            <input type="number" step="0.01" min="0" value={form.earlyPaymentDiscount} onChange={e => setForm({...form, earlyPaymentDiscount: +e.target.value})} className={inp} />
            <p className="text-xs text-gray-500 mt-1">Opcional. Aplicado no boleto PIX hibrido se pagar ate a data de vencimento.</p>
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium mb-1">Profile Mikrotik</label>
            <input
              value={form.mikrotikProfile}
              onChange={e => setForm({ ...form, mikrotikProfile: e.target.value })}
              placeholder="Ex: plano-100mb (nome exato do profile PPPoE no Mikrotik)"
              className={inp}
            />
            <p className="text-xs text-gray-500 mt-1">Usado na reativação do contrato após suspensão. Se vazio, o sistema deriva do nome do plano.</p>
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium mb-1">Disponivel nos POPs</label>
            <p className="text-xs text-gray-500 mb-2">Se nenhum POP for selecionado, o plano fica disponivel em todos.</p>
            {pops.length === 0 ? (
              <p className="text-xs text-gray-500">Nenhum POP cadastrado.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                {pops.map((pop) => {
                  const checked = popIds.includes(Number(pop.id));
                  return (
                    <label key={pop.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const id = Number(pop.id);
                          setPopIds((prev) =>
                            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                          );
                        }}
                        className="w-4 h-4 accent-primary"
                      />
                      {pop.name}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="border border-gray-200 dark:border-gray-700 rounded-xl p-4">
        <div className="flex items-center gap-3 mb-3">
          <input type="checkbox" id="promo" checked={form.promoEnabled} onChange={e => setForm({...form, promoEnabled: e.target.checked})} className="w-4 h-4 accent-primary" />
          <label htmlFor="promo" className="text-sm font-semibold cursor-pointer">Ativar promoção</label>
        </div>

        {form.promoEnabled && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><label className="block text-sm font-medium mb-1">Valor promocional (R$) *</label><input type="number" step="0.01" min="0" required value={form.promoPrice} onChange={e => setForm({...form, promoPrice: +e.target.value})} className={inp} /></div>
              <div><label className="block text-sm font-medium mb-1">Duração (meses) *</label><input type="number" min="1" required value={form.promoMonths} onChange={e => setForm({...form, promoMonths: +e.target.value})} className={inp} /></div>
            </div>

            {form.promoPrice > 0 && form.price > 0 && (
              <div className="bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800 rounded-lg p-3 text-sm">
                <p className="font-medium text-orange-800 dark:text-orange-300 mb-1">Preview de cobrança:</p>
                <p className="text-orange-700 dark:text-orange-400">Meses 1–{form.promoMonths}: <strong>R$ {form.promoPrice.toFixed(2).replace('.', ',')}</strong></p>
                <p className="text-orange-700 dark:text-orange-400">Mês {form.promoMonths + 1}+: <strong>R$ {form.price.toFixed(2).replace('.', ',')}</strong></p>
                <p className="text-xs text-orange-600 dark:text-orange-500 mt-1">ℹ️ Nos primeiros {form.promoMonths} meses o cliente pagará R$ {form.promoPrice.toFixed(2).replace('.', ',')}. Após esse período, o valor volta para R$ {form.price.toFixed(2).replace('.', ',')} automaticamente.</p>
              </div>
            )}
          </div>
        )}
      </section>

      {mode === 'edit' && (
        <section>
          <h2 className="text-sm font-semibold text-primary mb-3">NFCom</h2>
          <div>
            <label className="block text-sm font-medium mb-1">Grupo Fiscal NFCom</label>
            <select
              value={nfcomGrupoFiscalId}
              onChange={(e) => setNfcomGrupoFiscalId(e.target.value)}
              className={inp}
            >
              <option value="">Nenhum (usa configuracao global)</option>
              {gruposFiscais.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nome}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">
              Grupo fiscal padrao para contratos deste plano. Salvo junto com o plano.
            </p>
          </div>
        </section>
      )}

      <div className="flex gap-3 pt-4 border-t border-gray-200 dark:border-gray-700">
        <button type="button" onClick={() => router.push('/configuracoes/planos')} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
        <button type="submit" disabled={loading} className="px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Salvar plano</button>
      </div>
    </form>
  );
}
