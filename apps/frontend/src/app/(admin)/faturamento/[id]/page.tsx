'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Copy } from 'lucide-react';
import { getSaasInvoice, paySaasInvoice, cancelSaasInvoice, getSaasInvoicePix, downloadSaasInvoicePdf } from '@/lib/saas-invoices-api';
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge';

const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

type PixData = {
  qrcode: string;
  qrcode_image: string;
  tx_id: string;
};

export default function SaasInvoiceDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [inv, setInv] = useState<any>(null);
  const [showPay, setShowPay] = useState(false);
  const [showPix, setShowPix] = useState(false);
  const [pixData, setPixData] = useState<PixData | null>(null);
  const [pixError, setPixError] = useState<string | null>(null);
  const [pixLoading, setPixLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [payForm, setPayForm] = useState({ paidAt: new Date().toISOString().split('T')[0], paymentMethod: 'pix', notes: '' });
  const [pdfLoading, setPdfLoading] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = () => { if (id) getSaasInvoice(id as string).then(r => setInv(r.data)).catch(() => {}); };
  useEffect(load, [id]);

  const handlePay = async () => {
    setLoading(true);
    try { await paySaasInvoice(id as string, payForm); setShowPay(false); load(); } catch (e: any) { alert(e.response?.data?.message || 'Erro'); }
    setLoading(false);
  };

  const handleCancel = async () => {
    if (!confirm('Cancelar esta fatura?')) return;
    try { await cancelSaasInvoice(id as string); load(); } catch (e: any) { alert(e.response?.data?.message || 'Erro'); }
  };

  const handleVerPix = async () => {
    setShowPix(true);
    setPixData(null);
    setPixError(null);
    setPixLoading(true);
    try {
      const { data } = await getSaasInvoicePix(id as string);
      setPixData(data);
    } catch (e: any) {
      setPixError(e.response?.data?.message || 'Erro ao gerar PIX');
    }
    setPixLoading(false);
  };

  const copyToClipboard = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPdf = async () => {
    setPdfLoading(true);
    try {
      const { data } = await downloadSaasInvoicePdf(id as string);
      const slug = inv?.provider?.slug || 'provedor';
      const ref = inv?.reference_month || 'fatura';
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fatura-${ref}-${slug}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao gerar PDF');
    }
    setPdfLoading(false);
  };

  if (!inv) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;

  const canPay = inv.status === 'pending' || inv.status === 'overdue';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3"><h1 className="text-2xl font-bold">{inv.provider?.company_name}</h1><InvoiceStatusBadge status={inv.status} /></div>
        <div className="flex gap-2">
          {canPay && (
            <button onClick={handleVerPix} className="px-3 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm">
              Ver PIX
            </button>
          )}
          {canPay && (
            <button
              onClick={handleDownloadPdf}
              disabled={pdfLoading}
              className="px-3 py-2 border border-primary text-primary rounded-md text-sm hover:bg-primary/10 disabled:opacity-50"
            >
              {pdfLoading ? 'Gerando PDF...' : 'Baixar PDF'}
            </button>
          )}
          {canPay && <button onClick={() => setShowPay(true)} className="px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-md text-sm">Registrar Pagamento</button>}
          {canPay && <button onClick={handleCancel} className="px-3 py-2 border border-red-500 text-red-500 rounded-md text-sm hover:bg-red-50 dark:hover:bg-red-900/20">Cancelar</button>}
          <button onClick={() => router.push('/faturamento')} className="px-3 py-2 border border-border rounded-md text-sm hover:bg-accent">Voltar</button>
        </div>
      </div>

      <div className="border border-border rounded-lg p-5 bg-card space-y-3 text-sm max-w-lg">
        <div className="flex justify-between"><span className="text-muted-foreground">Provedor</span><span>{inv.provider?.company_name}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Mes referencia</span><span>{inv.reference_month}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Valor</span><span className="font-bold">{fmt(+inv.amount)}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Vencimento</span><span>{new Date(inv.due_date).toLocaleDateString('pt-BR')}</span></div>
        {inv.paid_at && <div className="flex justify-between"><span className="text-muted-foreground">Pago em</span><span>{new Date(inv.paid_at).toLocaleDateString('pt-BR')}</span></div>}
        {inv.payment_method && <div className="flex justify-between"><span className="text-muted-foreground">Forma</span><span>{inv.payment_method}</span></div>}
        {inv.notes && <div className="flex justify-between"><span className="text-muted-foreground">Obs</span><span>{inv.notes}</span></div>}
      </div>

      {showPix && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowPix(false)}>
          <div className="bg-card border border-border rounded-lg p-6 w-full max-w-md" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-4">PIX — Gateway Interno</h3>

            {pixLoading && (
              <div className="flex justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
              </div>
            )}

            {!pixLoading && pixError && (
              <div className="space-y-3">
                <p className="text-sm text-red-600 dark:text-red-400">{pixError}</p>
                {pixError.includes('nao foi configurado') && (
                  <Link href="/faturamento/configuracoes" className="text-sm text-primary hover:underline">
                    Ir para configuracao do Gateway Interno
                  </Link>
                )}
              </div>
            )}

            {!pixLoading && pixData && (
              <div className="space-y-3">
                {pixData.qrcode_image && (
                  <div className="flex justify-center">
                    <img src={pixData.qrcode_image} alt="QR Code PIX" className="w-48 h-48" />
                  </div>
                )}
                <p className="text-xs text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
                  Baixa manual: confira o comprovante do provedor antes de registrar o pagamento.
                </p>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Copia e cola:</p>
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={pixData.qrcode}
                      className="flex-1 px-3 py-2 rounded-lg border border-border bg-muted text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => copyToClipboard(pixData.qrcode)}
                      className="px-3 py-2 border border-border rounded-lg text-xs hover:bg-accent"
                    >
                      {copied ? 'Copiado' : <Copy size={14} />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end mt-4">
              <button type="button" onClick={() => setShowPix(false)} className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent">
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {showPay && <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowPay(false)}>
        <div className="bg-card border border-border rounded-lg p-6 w-full max-w-md" onClick={e => e.stopPropagation()}>
          <h3 className="text-lg font-semibold mb-4">Registrar Pagamento</h3>
          <div className="space-y-3">
            <div><label className="block text-sm font-medium mb-1">Data</label><input type="date" value={payForm.paidAt} onChange={e => setPayForm({...payForm, paidAt: e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm" /></div>
            <div><label className="block text-sm font-medium mb-1">Forma</label><select value={payForm.paymentMethod} onChange={e => setPayForm({...payForm, paymentMethod: e.target.value})} className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm">
              <option value="pix">PIX</option><option value="boleto">Boleto</option><option value="transferencia">Transferencia</option><option value="outro">Outro</option>
            </select></div>
          </div>
          <div className="flex gap-3 mt-4">
            <button onClick={() => setShowPay(false)} className="px-4 py-2 border border-border rounded-md text-sm hover:bg-accent">Cancelar</button>
            <button onClick={handlePay} disabled={loading} className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-md text-sm font-medium disabled:opacity-50">Confirmar</button>
          </div>
        </div>
      </div>}
    </div>
  );
}
