'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Copy, Loader2 } from 'lucide-react';
import { getInvoice, getInvoiceBoletoPdf, payInvoice, cancelInvoice } from '@/lib/invoices-api';
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge';
import api, { getConfiguredGateways, getInternalConfig } from '@/lib/api';
import { parseConfiguredGateways, pickGatewayForContract } from '@/lib/gateway-utils';
import {
  downloadPdfFromSource,
  isExternalBoletoPage,
  usePdfDisplayUrl,
} from '@/lib/pdf-blob';
import { formatDateBr } from '@/lib/format-date';

const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

export default function InvoiceDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [inv, setInv] = useState<any>(null);
  const [showPay, setShowPay] = useState(false);
  const [showCharge, setShowCharge] = useState(false);
  const [chargeMethod, setChargeMethod] = useState<'pix' | 'boleto'>('pix');
  const [chargeGateway, setChargeGateway] = useState<'efi' | 'asaas' | 'sicoob' | 'internal' | 'lytex'>('internal');
  const [efiConfigured, setEfiConfigured] = useState(false);
  const [asaasConfigured, setAsaasConfigured] = useState(false);
  const [sicoobConfigured, setSicoobConfigured] = useState(false);
  const [lytexConfigured, setLytexConfigured] = useState(false);
  const [internalConfigured, setInternalConfigured] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [chargeResult, setChargeResult] = useState<any>(null);
  const [payForm, setPayForm] = useState({ paidAt: new Date().toISOString().split('T')[0], paymentMethod: 'pix', notes: '' });
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState('');
  const [boletoPdfSource, setBoletoPdfSource] = useState<string | null>(null);
  const [boletoPdfLoading, setBoletoPdfLoading] = useState(false);
  const [boletoPdfError, setBoletoPdfError] = useState('');
  const boletoPageUrl = isExternalBoletoPage(inv?.boleto_link) ? inv.boleto_link : null;
  const boletoPdfUrl = usePdfDisplayUrl(boletoPdfSource);
  const hasBoletoPdf = Boolean(inv?.has_boleto_pdf);

  const load = () => {
    if (!id) return;
    setBoletoPdfSource(null);
    setBoletoPdfError('');
    getInvoice(id as string).then(r => setInv(r.data)).catch(() => {});
  };

  const fetchBoletoPdf = async (): Promise<string | null> => {
    if (boletoPdfSource) return boletoPdfSource;
    setBoletoPdfLoading(true);
    setBoletoPdfError('');
    try {
      const { data } = await getInvoiceBoletoPdf(String(id));
      const source = String(data?.boleto_pdf || '').trim();
      if (!source) {
        setBoletoPdfError('PDF do boleto nao encontrado.');
        return null;
      }
      setBoletoPdfSource(source);
      return source;
    } catch {
      setBoletoPdfError('Nao foi possivel carregar o PDF do boleto.');
      return null;
    } finally {
      setBoletoPdfLoading(false);
    }
  };
  useEffect(load, [id]);

  const handlePay = async () => {
    setLoading(true);
    try { await payInvoice(id as string, payForm); setShowPay(false); load(); } catch (e: any) { alert(e.response?.data?.message || 'Erro'); }
    setLoading(false);
  };

  const handleCancel = async () => {
    const reason = prompt('Motivo do cancelamento do titulo:');
    if (!reason?.trim()) return;
    if (!confirm('Cancelar este titulo?')) return;
    try {
      const result = await cancelInvoice(id as string, reason.trim());
      if (result.data?.gateway_warning) {
        alert(`Cancelamento Realizado com Sucesso.\n\nAviso portador: ${result.data.gateway_warning}`);
      } else {
        alert('Cancelamento Realizado com Sucesso');
      }
      load();
    } catch (e: any) { alert(e.response?.data?.message || 'Erro'); }
  };

  const openChargeModal = async () => {
    try {
      const [efiRes, asaasRes, sicoobRes, internalRes, configuredRes] = await Promise.all([
        api.get('/isp/gateways/efi/config').catch(() => ({ data: null })),
        api.get('/isp/gateways/asaas/config').catch(() => ({ data: null })),
        api.get('/isp/gateways/sicoob/config').catch(() => ({ data: null })),
        getInternalConfig().catch(() => ({ data: null })),
        getConfiguredGateways().catch(() => ({ data: [] })),
      ]);
      const configuredValues = new Set(
        parseConfiguredGateways(configuredRes.data).map((g) => g.value),
      );
      const hasEfi = !!efiRes.data || configuredValues.has('efi');
      const hasAsaas = !!asaasRes.data || configuredValues.has('asaas');
      const hasSicoob = !!sicoobRes.data || configuredValues.has('sicoob');
      const hasLytex = configuredValues.has('lytex');
      // Internal vive em gateway_configs (modelo atual); getInternalConfig sozinho lia so a tabela legada
      const hasInternal = !!internalRes.data || configuredValues.has('internal');
      setEfiConfigured(hasEfi);
      setAsaasConfigured(hasAsaas);
      setSicoobConfigured(hasSicoob);
      setLytexConfigured(hasLytex);
      setInternalConfigured(hasInternal);
      const defaultGateway = pickGatewayForContract(
        inv?.contract_id,
        [],
        { internal: hasInternal, efi: hasEfi, asaas: hasAsaas, sicoob: hasSicoob, lytex: hasLytex },
        inv?.contract_gateway,
      ) as 'efi' | 'asaas' | 'sicoob' | 'internal' | 'lytex';
      setChargeGateway(defaultGateway);
      if (defaultGateway === 'internal') {
        setChargeMethod('pix');
      } else if (defaultGateway === 'sicoob' || defaultGateway === 'efi' || defaultGateway === 'asaas' || defaultGateway === 'lytex') {
        setChargeMethod('boleto');
      }
      setShowCharge(true);
    } catch {
      alert('Erro ao carregar configuracao dos gateways');
    }
  };

  const handleGenerateCharge = async () => {
    setGenerating(true);
    try {
      const r = await api.post('/isp/gateways/charge', {
        invoice_id: id as string,
        payment_method: chargeMethod,
        gateway: chargeGateway,
      });
      setChargeResult(r.data);
      setShowCharge(false);
      load();
    } catch (e: any) { alert(e.response?.data?.message || 'Erro ao gerar cobranca'); }
    setGenerating(false);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 2000);
  };

  if (!inv) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;

  const hasCharge = inv.gateway_charge_id;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3"><h1 className="text-2xl font-bold">{inv.client_name}</h1><InvoiceStatusBadge status={inv.status} /></div>
        <div className="flex gap-2">
          {(inv.status === 'pending' || inv.status === 'overdue') && <button onClick={() => setShowPay(true)} className="px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm">Registrar Pagamento</button>}
          {(inv.status === 'pending' || inv.status === 'overdue') && <button onClick={handleCancel} className="px-3 py-2 border border-red-500 text-red-500 rounded-lg text-sm hover:bg-red-50 dark:hover:bg-red-900/20">Cancelar</button>}
          <button onClick={() => router.push('/financeiro')} className="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Voltar</button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="provix-card space-y-3 text-sm">
          <h3 className="font-semibold text-base mb-3">Informações</h3>
          <div className="flex justify-between"><span className="text-gray-500">Cliente</span><span>{inv.client_name}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Plano</span><span>{inv.service_plan_name}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Mês referência</span><span>{inv.reference_month}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Vencimento</span><span>{formatDateBr(inv.due_date)}</span></div>
          {inv.paid_at && <div className="flex justify-between"><span className="text-gray-500">Pago em</span><span>{formatDateBr(inv.paid_at)}</span></div>}
          {inv.payment_method && <div className="flex justify-between"><span className="text-gray-500">Forma</span><span className="capitalize">{inv.payment_method}</span></div>}
        </div>
        <div className="provix-card space-y-3 text-sm">
          <h3 className="font-semibold text-base mb-3">Valores</h3>
          <div className="flex justify-between"><span className="text-gray-500">Valor original</span><span>{fmt(+inv.amount)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Desconto</span><span className="text-green-500">-{fmt(+inv.discount)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Multa</span><span className={+inv.fine > 0 ? 'text-red-500' : ''}>{fmt(+inv.fine)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Juros</span><span className={+inv.interest > 0 ? 'text-red-500' : ''}>{fmt(+inv.interest)}</span></div>
          <div className="flex justify-between border-t border-gray-200 dark:border-gray-800 pt-2"><span className="font-semibold">Total</span><span className="font-bold text-lg">{fmt(+inv.total)}</span></div>
        </div>
      </div>

      {/* Seção de Cobrança */}
      <div className="provix-card">
        <h3 className="font-semibold text-base mb-4">Cobrança</h3>

        {inv.status === 'paid' ? (
          <div className="flex items-center gap-2 text-green-600"><span className="text-lg">✅</span><span className="font-medium">Fatura paga</span></div>
        ) : hasCharge ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <span>Gateway: <strong className="text-gray-900 dark:text-gray-100">{inv.gateway?.toUpperCase()}</strong></span>
              <span>·</span>
              <span>Método: <strong className="text-gray-900 dark:text-gray-100 capitalize">{inv.payment_method}</strong></span>
            </div>

            {inv.pix_qrcode && (
              <div className="space-y-3">
                {inv.pix_qrcode_image && (
                  <div className="flex justify-center">
                    <img src={inv.pix_qrcode_image} alt="QR Code PIX" className="w-48 h-48" />
                  </div>
                )}
                {inv.gateway === 'internal' && inv.payment_method === 'pix' && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
                    Baixa manual: confira o comprovante enviado pelo cliente antes de registrar o pagamento.
                  </p>
                )}
                <div>
                  <p className="text-xs text-gray-500 mb-1">Codigo PIX (copia e cola):</p>
                  <div className="flex gap-2">
                    <input readOnly value={inv.pix_qrcode} className="flex-1 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-mono break-all" />
                    <button onClick={() => copyToClipboard(inv.pix_qrcode, 'pix')} className="shrink-0 px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-xs hover:bg-gray-50 dark:hover:bg-gray-800">
                      {copied === 'pix' ? 'Copiado' : <Copy size={14} />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {inv.payment_method === 'boleto' && (inv.boleto_barcode || boletoPageUrl || hasBoletoPdf) && (
              <div className="space-y-3">
                {inv.boleto_barcode && (
                <div>
                  <p className="text-xs text-gray-500 mb-1">Código de barras:</p>
                  <div className="flex gap-2">
                    <input readOnly value={inv.boleto_barcode} className="flex-1 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-mono" />
                    <button onClick={() => copyToClipboard(inv.boleto_barcode, 'barcode')} className="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-xs hover:bg-gray-50 dark:hover:bg-gray-800">
                      {copied === 'barcode' ? 'Copiado' : <Copy size={14} />}
                    </button>
                  </div>
                </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {boletoPageUrl && (
                    <a href={boletoPageUrl} target="_blank" rel="noreferrer" className="px-3 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-xs font-medium">
                      Abrir boleto
                    </a>
                  )}
                  {hasBoletoPdf && !boletoPdfUrl && (
                    <button
                      type="button"
                      onClick={() => { void fetchBoletoPdf(); }}
                      disabled={boletoPdfLoading}
                      className="px-3 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-xs font-medium disabled:opacity-50 inline-flex items-center gap-2"
                    >
                      {boletoPdfLoading && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                      Abrir Boleto PDF
                    </button>
                  )}
                  {boletoPdfUrl && (
                    <a href={boletoPdfUrl} target="_blank" rel="noreferrer" className="px-3 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-xs font-medium">
                      Abrir Boleto PDF
                    </a>
                  )}
                  {hasBoletoPdf && (
                    <button
                      type="button"
                      disabled={boletoPdfLoading}
                      onClick={() => {
                        void (async () => {
                          const source = await fetchBoletoPdf();
                          if (!source) return;
                          const ok = downloadPdfFromSource(source, `boleto-fatura-${inv.id}.pdf`);
                          if (!ok) setBoletoPdfError('Nao foi possivel baixar o PDF do boleto.');
                        })();
                      }}
                      className="px-3 py-2 border border-[#DC2626] text-[#DC2626] rounded-lg text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-50"
                    >
                      Baixar PDF
                    </button>
                  )}
                </div>
                {boletoPdfLoading && (
                  <p className="text-xs text-gray-500">Carregando o PDF do boleto.</p>
                )}
                {boletoPdfError && (
                  <p className="text-xs text-red-500">{boletoPdfError}</p>
                )}
                {boletoPageUrl && !boletoPdfUrl && !hasBoletoPdf && (
                  <p className="text-xs text-gray-500">
                    O boleto da Lytex abre em nova aba. O painel do gateway nao permite exibir a pagina dentro do Provix.
                  </p>
                )}
                {boletoPdfUrl && (
                  <iframe title="Boleto PDF" src={boletoPdfUrl} className="mt-3 h-96 w-full rounded-lg border border-gray-200 dark:border-gray-700" />
                )}
              </div>
            )}
          </div>
        ) : (
          <div>
            <p className="text-sm text-gray-500 mb-3">Nenhuma cobrança gerada para esta fatura.</p>
            {(inv.status === 'pending' || inv.status === 'overdue') && (
              <button onClick={openChargeModal} className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium">Gerar Cobranca</button>
            )}
          </div>
        )}
      </div>

      {/* Modal Gerar Cobrança */}
      {showCharge && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowCharge(false)}>
          <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-6 w-full max-w-sm shadow-xl" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-4">Gerar Cobranca — Fatura {id}</h3>
            <div className="mb-4">
              <p className="text-sm font-medium mb-2">Gateway:</p>
              <div className="space-y-2">
                <label className={`flex items-center gap-2 text-sm ${efiConfigured ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                  <input
                    type="radio"
                    checked={chargeGateway === 'efi'}
                    disabled={!efiConfigured}
                    onChange={() => {
                      setChargeGateway('efi');
                      setChargeMethod('boleto');
                    }}
                    className="accent-primary"
                  />
                  <span>Gerencianet Efi {!efiConfigured && '(nao configurado)'}</span>
                </label>
                <label className={`flex items-center gap-2 text-sm ${asaasConfigured ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                  <input
                    type="radio"
                    checked={chargeGateway === 'asaas'}
                    disabled={!asaasConfigured}
                    onChange={() => {
                      setChargeGateway('asaas');
                      setChargeMethod('boleto');
                    }}
                    className="accent-primary"
                  />
                  <span>Asaas {!asaasConfigured && '(nao configurado)'}</span>
                </label>
                <label className={`flex items-center gap-2 text-sm ${sicoobConfigured ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                  <input
                    type="radio"
                    checked={chargeGateway === 'sicoob'}
                    disabled={!sicoobConfigured}
                    onChange={() => {
                      setChargeGateway('sicoob');
                      setChargeMethod('boleto');
                    }}
                    className="accent-primary"
                  />
                  <span>Sicoob {!sicoobConfigured && '(nao configurado)'}</span>
                </label>
                <label className={`flex items-center gap-2 text-sm ${lytexConfigured ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                  <input
                    type="radio"
                    checked={chargeGateway === 'lytex'}
                    disabled={!lytexConfigured}
                    onChange={() => {
                      setChargeGateway('lytex');
                      setChargeMethod('boleto');
                    }}
                    className="accent-primary"
                  />
                  <span>Lytex {!lytexConfigured && '(nao configurado)'}</span>
                </label>
                <label className={`flex items-center gap-2 text-sm ${internalConfigured ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                  <input
                    type="radio"
                    checked={chargeGateway === 'internal'}
                    disabled={!internalConfigured}
                    onChange={() => {
                      setChargeGateway('internal');
                      setChargeMethod('pix');
                    }}
                    className="accent-primary"
                  />
                  <span>Cobranca Interna {!internalConfigured && '(nao configurado)'}</span>
                </label>
              </div>
            </div>
            <div className="mb-6">
              <p className="text-sm font-medium mb-2">Metodo de Pagamento:</p>
              <div className="space-y-2">
                {(['pix', 'boleto'] as const).map(m => (
                  <label key={m} className={`flex items-center gap-2 text-sm ${chargeGateway === 'internal' && m === 'boleto' ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                    <input
                      type="radio"
                      checked={chargeMethod === m}
                      disabled={chargeGateway === 'internal' && m === 'boleto'}
                      onChange={() => setChargeMethod(m)}
                      className="accent-primary"
                    />
                    <span>
                      {m === 'pix'
                        ? 'Somente PIX (sem boleto PDF)'
                        : chargeGateway === 'sicoob' || chargeGateway === 'efi' || chargeGateway === 'asaas' || chargeGateway === 'lytex'
                          ? 'Boleto + PIX (hibrido — inclui PDF e chave PIX)'
                          : 'Boleto Bancario'}
                    </span>
                  </label>
                ))}
              </div>
              {(chargeGateway === 'sicoob' || chargeGateway === 'efi' || chargeGateway === 'asaas' || chargeGateway === 'lytex') && chargeMethod === 'boleto' && (
                <p className="mt-2 text-xs text-gray-500">
                  O boleto bancario ja gera a chave PIX (copia e cola) na mesma cobranca.
                </p>
              )}
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowCharge(false)} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
              <button onClick={handleGenerateCharge} disabled={generating || (!efiConfigured && !asaasConfigured && !sicoobConfigured && !lytexConfigured && !internalConfigured)} className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2">
                {generating && <Loader2 size={14} className="animate-spin" />}Gerar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Registrar Pagamento */}
      {showPay && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowPay(false)}>
          <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-6 w-full max-w-md shadow-xl" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-4">Registrar Pagamento</h3>
            <div className="space-y-3">
              <div><label className="block text-sm font-medium mb-1">Data do pagamento</label><input type="date" value={payForm.paidAt} onChange={e => setPayForm({...payForm, paidAt: e.target.value})} className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm" /></div>
              <div><label className="block text-sm font-medium mb-1">Forma de pagamento</label>
                <select value={payForm.paymentMethod} onChange={e => setPayForm({...payForm, paymentMethod: e.target.value})} className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm">
                  <option value="pix">PIX</option><option value="boleto">Boleto</option><option value="dinheiro">Dinheiro</option><option value="cartao_credito">Cartão de Crédito</option><option value="cartao_debito">Cartão de Débito</option><option value="transferencia">Transferência</option><option value="outro">Outro</option>
                </select>
              </div>
              <div><label className="block text-sm font-medium mb-1">Observações</label><textarea value={payForm.notes} onChange={e => setPayForm({...payForm, notes: e.target.value})} rows={2} className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm" /></div>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={() => setShowPay(false)} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
              <button onClick={handlePay} disabled={loading} className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">Confirmar Pagamento</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
