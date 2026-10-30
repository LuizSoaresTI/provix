'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, FileText, Loader2, Send, Settings } from 'lucide-react';
import {
  aprovarLoteNfcom,
  aprovarNfcom,
  cancelarNfcom,
  downloadNfcomDanfe,
  downloadNfcomXml,
  downloadNfcomXmlsLote,
  emitirNfcom,
  excluirNfcomRejeitadasSemFatura,
  getNfcomByInvoice,
  getNfcomDetail,
  getNfcomList,
  getNfcomPendentesAprovacao,
  getNfcomResumo,
  getNfcomSettings,
  prepararLoteNfcom,
} from '@/lib/api';
import { NfcomStatusBadge } from '@/components/nfcom/NfcomStatusBadge';
import { useToast } from '@/components/ui/Toast';
import { getPops } from '@/lib/network-api';

type NfcomRow = {
  id: number;
  invoice_id: number;
  competencia: string;
  numero: number;
  serie: string;
  tipo: string;
  status: string;
  valor: number | string;
  client_name: string;
  cpf_cnpj: string;
  emitida_at: string | null;
};

type PendenteRow = NfcomRow & {
  chave_acesso: string | null;
  pop_id?: number | null;
  pop_name?: string | null;
  invoice_status?: string | null;
};

type PopOption = {
  id: number;
  name: string;
};

type ResumoPop = {
  pop_id: number | null;
  pop_name: string | null;
  autorizadas: number | string;
  rejeitadas: number | string;
};

const fmtMoney = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v);

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function partesHojeFortaleza() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Fortaleza',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const ano = parts.find((parte) => parte.type === 'year')?.value || '';
  const mes = parts.find((parte) => parte.type === 'month')?.value || '';
  const dia = parts.find((parte) => parte.type === 'day')?.value || '';
  return { competencia: `${ano}-${mes}`, data: `${ano}-${mes}-${dia}` };
}

function currentCompetencia() {
  return partesHojeFortaleza().competencia;
}

function competenciaAtrasada(competencia: string) {
  const comp = String(competencia || '').slice(0, 7);
  return /^\d{4}-\d{2}$/.test(comp) && comp < currentCompetencia();
}

function fmtCompetencia(ym: string) {
  const [y, m] = ym.split('-');
  const idx = parseInt(m, 10) - 1;
  return idx >= 0 && idx < 12 ? `${MESES[idx]}/${y}` : ym;
}

function fmtDoc(doc: string) {
  const d = (doc || '').replace(/\D/g, '');
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return doc || '—';
}

function fmtDateTime(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtTipo(tipo: string) {
  if (tipo === 'normal') return 'Normal';
  if (tipo === 'substituicao') return 'Substituicao';
  return tipo;
}

function fmtChaveParcial(chave: string | null) {
  if (!chave) return '—';
  if (chave.length <= 16) return chave;
  return `${chave.slice(0, 8)}...${chave.slice(-4)}`;
}

function NfcomPageContent() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const invoiceParam = searchParams.get('invoice');
  const [nfcoms, setNfcoms] = useState<NfcomRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [listReady, setListReady] = useState(false);
  const [filtroCompetencia, setFiltroCompetencia] = useState(currentCompetencia);
  const [filtroStatus, setFiltroStatus] = useState('');
  const [highlightInvoiceId, setHighlightInvoiceId] = useState<number | null>(null);
  const [emitindo, setEmitindo] = useState(false);
  const [cancelandoId, setCancelandoId] = useState<number | null>(null);
  const [reemitindoId, setReemitindoId] = useState<number | null>(null);
  const [reemitindoMassa, setReemitindoMassa] = useState(false);
  const [reemitirProgresso, setReemitirProgresso] = useState(0);
  const [semFatura, setSemFatura] = useState(false);
  const [buscaSemFatura, setBuscaSemFatura] = useState(false);
  const [excluindoSemFatura, setExcluindoSemFatura] = useState(false);
  const [xmlModal, setXmlModal] = useState({ open: false, xml: '' });
  const [xmlLoading, setXmlLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [downloadingDanfeId, setDownloadingDanfeId] = useState<number | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [pendentesAprovacao, setPendentesAprovacao] = useState<PendenteRow[]>([]);
  const [selecionados, setSelecionados] = useState<number[]>([]);
  const [aprovando, setAprovando] = useState(false);
  const [aprovandoLoteAtivo, setAprovandoLoteAtivo] = useState(false);
  const [carregandoPendentes, setCarregandoPendentes] = useState(false);
  const [aprovacaoAutomatica, setAprovacaoAutomatica] = useState(false);
  const [pops, setPops] = useState<PopOption[]>([]);
  const [resumoPops, setResumoPops] = useState<ResumoPop[]>([]);
  const [popPendente, setPopPendente] = useState('');
  const [semFaturaPendente, setSemFaturaPendente] = useState(false);
  const [popLista, setPopLista] = useState('');
  const [calendario, setCalendario] = useState<{
    ids: number[];
    atrasadas: number;
    data: string;
  } | null>(null);

  const saveBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const filenameFromDisposition = (header?: string, fallback = 'download') => {
    if (!header) return fallback;
    const m = /filename="?([^";\n]+)"?/i.exec(header);
    return m?.[1] || fallback;
  };

  const carregarPendentes = useCallback(async () => {
    setCarregandoPendentes(true);
    try {
      const { data } = await getNfcomPendentesAprovacao();
      setPendentesAprovacao(data || []);
      setSelecionados((prev) => prev.filter((id) => (data || []).some((n: PendenteRow) => n.id === id)));
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      toast.error(apiErr.response?.data?.message || 'Erro ao carregar pendentes de aprovacao');
      setPendentesAprovacao([]);
    }
    setCarregandoPendentes(false);
  }, [toast]);

  useEffect(() => {
    carregarPendentes();
  }, [carregarPendentes]);

  useEffect(() => {
    getNfcomSettings()
      .then((r) => setAprovacaoAutomatica(!!r.data?.nfcom_aprovacao_automatica))
      .catch(() => setAprovacaoAutomatica(false));
    getPops()
      .then((r) => {
        const rows = Array.isArray(r.data) ? (r.data as PopOption[]) : [];
        setPops([...rows].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      })
      .catch(() => setPops([]));
  }, []);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const filtrarSemFatura = filtroStatus === 'rejeitada' && semFatura;
      const { data } = await getNfcomList({
        competencia: filtroCompetencia,
        status: filtroStatus || undefined,
        pop_id: popLista || undefined,
        sem_fatura: filtrarSemFatura || undefined,
      });
      setNfcoms(data || []);
      setBuscaSemFatura(filtrarSemFatura);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao carregar NFComs');
      setNfcoms([]);
      setBuscaSemFatura(false);
    }
    if (/^\d{4}-\d{2}$/.test(filtroCompetencia)) {
      try {
        const resumo = await getNfcomResumo(filtroCompetencia);
        setResumoPops(Array.isArray(resumo.data) ? resumo.data : []);
      } catch {
        setResumoPops([]);
      }
    }
    setLoading(false);
  }, [filtroCompetencia, filtroStatus, popLista, semFatura]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const invId = invoiceParam ? Number(invoiceParam) : 0;
      if (invId > 0) {
        try {
          const { data } = await getNfcomByInvoice(invId);
          if (cancelled) return;
          const notas = Array.isArray(data) ? data : [];
          const nota =
            notas.find((n: NfcomRow) => n.status === 'autorizada') || notas[0] || null;
          setHighlightInvoiceId(invId);
          if (nota?.competencia) {
            setFiltroCompetencia(nota.competencia);
          }
        } catch {
          if (!cancelled) setHighlightInvoiceId(invId);
        }
      }
      if (!cancelled) setListReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [invoiceParam]);

  useEffect(() => {
    if (!listReady) return;
    fetchList();
  }, [listReady, fetchList]);

  useEffect(() => {
    if (!highlightInvoiceId || loading) return;
    const el = document.getElementById(`nfcom-invoice-${highlightInvoiceId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlightInvoiceId, loading, nfcoms]);

  const faturasReemitir = useMemo(() => {
    if (buscaSemFatura) return [];
    const ids = new Set<number>();
    for (const row of nfcoms) {
      if (row.status === 'rejeitada' || row.status === 'pendente') ids.add(row.invoice_id);
    }
    return Array.from(ids);
  }, [nfcoms, buscaSemFatura]);

  const pendentesVisiveis = useMemo(() => {
    return pendentesAprovacao.filter((nota) => {
      if (popPendente && Number(nota.pop_id) !== Number(popPendente)) return false;
      if (!semFaturaPendente) return true;
      return !nota.invoice_status || nota.invoice_status === 'cancelled';
    });
  }, [pendentesAprovacao, popPendente, semFaturaPendente]);

  const linhasResumo = useMemo(() => {
    const quantidade = (valor: number | string | undefined) => Number(valor || 0);
    const porId = new Map(resumoPops.map((row) => [Number(row.pop_id), row]));
    const linhas = pops.map((pop) => {
      const row = porId.get(pop.id);
      return {
        id: pop.id,
        nome: pop.name,
        autorizadas: quantidade(row?.autorizadas),
        rejeitadas: quantidade(row?.rejeitadas),
      };
    });
    for (const row of resumoPops) {
      const id = row.pop_id == null ? null : Number(row.pop_id);
      if (id != null && pops.some((pop) => pop.id === id)) continue;
      const autorizadas = quantidade(row.autorizadas);
      const rejeitadas = quantidade(row.rejeitadas);
      if (autorizadas === 0 && rejeitadas === 0) continue;
      linhas.push({
        id: id ?? 0,
        nome: row.pop_name || 'Sem POP',
        autorizadas,
        rejeitadas,
      });
    }
    return linhas;
  }, [pops, resumoPops]);

  const stats = {
    total: nfcoms.length,
    autorizadas: linhasResumo.reduce((soma, linha) => soma + linha.autorizadas, 0),
    rejeitadas: linhasResumo.reduce((soma, linha) => soma + linha.rejeitadas, 0),
    pendentes: nfcoms.filter((n) => n.status === 'pendente').length,
    aguardandoAprovacao: pendentesVisiveis.length,
  };

  const toggleSelecionado = (id: number) => {
    setSelecionados((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelecionarTodos = () => {
    if (selecionados.length === pendentesVisiveis.length) {
      setSelecionados([]);
    } else {
      setSelecionados(pendentesVisiveis.map((n) => n.id));
    }
  };

  const executarAprovacao = async (ids: number[], dataEmissao?: string) => {
    const lote = ids.length > 1;
    if (lote) setAprovandoLoteAtivo(true);
    else setAprovando(true);
    try {
      if (lote) {
        const { data: result } = await aprovarLoteNfcom(ids, dataEmissao);
        toast.success(
          `Lote concluido. Autorizadas: ${result.autorizadas}. Rejeitadas: ${result.rejeitadas}.`,
        );
        setSelecionados([]);
      } else {
        const { data: result } = await aprovarNfcom(ids[0], dataEmissao);
        if (result.autorizada) {
          toast.success('NFCom autorizada com sucesso.');
        } else {
          toast.error(`NFCom rejeitada pela SEFAZ: ${result.xmotivo || 'verifique os dados.'}`);
        }
      }
      await carregarPendentes();
      await fetchList();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      toast.error(apiErr.response?.data?.message || apiErr.message || 'Erro ao aprovar');
    } finally {
      setAprovando(false);
      setAprovandoLoteAtivo(false);
    }
  };

  const abrirCalendarioSeAtrasada = (ids: number[]) => {
    const notas = ids
      .map((id) => pendentesVisiveis.find((nota) => nota.id === id))
      .filter((nota): nota is PendenteRow => !!nota);
    const atrasadas = notas.filter((nota) => competenciaAtrasada(nota.competencia)).length;
    if (atrasadas === 0) return false;
    setCalendario({ ids, atrasadas, data: partesHojeFortaleza().data });
    return true;
  };

  const handleAprovar = (row: PendenteRow) => {
    if (abrirCalendarioSeAtrasada([row.id])) return;
    if (!confirm('Aprovar e transmitir esta NFCom para a SEFAZ? Esta acao nao pode ser desfeita.')) return;
    void executarAprovacao([row.id]);
  };

  const handleAprovarLote = (apenasSelecionados: boolean) => {
    const ids = apenasSelecionados
      ? selecionados.filter((id) => pendentesVisiveis.some((n) => n.id === id))
      : pendentesVisiveis.map((n) => n.id);
    if (ids.length === 0) return;
    if (abrirCalendarioSeAtrasada(ids)) return;
    if (
      !confirm(
        `Aprovar e transmitir ${ids.length} NFCom(s) para a SEFAZ? Esta acao nao pode ser desfeita.`,
      )
    ) {
      return;
    }
    void executarAprovacao(ids);
  };

  const confirmarDataEmissao = () => {
    if (!calendario?.data) return;
    const { ids, data } = calendario;
    setCalendario(null);
    void executarAprovacao(ids, data);
  };

  const handlePrepararLote = async () => {
    const msg = aprovacaoAutomatica
      ? `Gerar e enviar NFCom em lote para a competencia ${fmtCompetencia(filtroCompetencia)}?\n\nA aprovacao automatica esta ligada: as notas serao montadas, aprovadas e transmitidas a SEFAZ.\n\nApenas faturas com nfcom_automatica=1 e sem nota autorizada ou pendente serao processadas.`
      : `Preparar NFCom em lote para a competencia ${fmtCompetencia(filtroCompetencia)}?\n\nAs notas serao montadas e assinadas, mas NAO transmitidas a SEFAZ. Apos a preparacao, aprove individualmente ou em lote na secao Aguardando Aprovacao.\n\nApenas faturas com nfcom_automatica=1 e sem nota autorizada ou pendente serao processadas.`;
    if (!confirm(msg)) return;
    setEmitindo(true);
    try {
      const { data } = await prepararLoteNfcom(filtroCompetencia);
      toast.success(
        data.aprovacao_automatica
          ? `Lote NFCom enviado a SEFAZ — ${data.autorizadas} autorizada(s), ${data.rejeitadas} rejeitada(s) de ${data.total} fatura(s).`
          : `Lote NFCom preparado — ${data.preparadas} preparada(s), ${data.rejeitadas} rejeitada(s) de ${data.total} fatura(s). Aguardando aprovacao.`,
      );
      await carregarPendentes();
      await fetchList();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      toast.error(apiErr.response?.data?.message || 'Erro ao preparar lote');
    }
    setEmitindo(false);
  };

  const handleCancelar = async (row: NfcomRow) => {
    const motivo = prompt('Motivo do cancelamento da NFCom (minimo 15 caracteres):');
    if (!motivo?.trim()) return;
    if (motivo.trim().length < 15) {
      alert('O motivo deve ter pelo menos 15 caracteres (exigencia da SEFAZ).');
      return;
    }
    if (!confirm(`Cancelar NFCom #${row.numero}/${row.serie} de ${row.client_name}?`)) return;
    setCancelandoId(row.id);
    try {
      await cancelarNfcom(row.id, motivo.trim());
      toast.success(
        `NFCom ${row.numero}/${row.serie} cancelada com sucesso para ${row.client_name}.`,
      );
      await fetchList();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      toast.error(apiErr.response?.data?.message || 'Erro ao cancelar NFCom');
    }
    setCancelandoId(null);
  };

  const handleReemitir = async (row: NfcomRow) => {
    if (!confirm(`Re-emitir NFCom para a fatura #${row.invoice_id}?`)) return;
    setReemitindoId(row.id);
    try {
      const { data } = await emitirNfcom(row.invoice_id);
      if (data.autorizada) {
        toast.success(
          `NFCom emitida com sucesso para ${row.client_name} — competencia ${fmtCompetencia(row.competencia)}.`,
        );
      } else {
        toast.error(
          `NFCom rejeitada para ${row.client_name}: ${data.xmotivo || data.erro_mensagem || 'verifique os detalhes'}`,
        );
      }
      await fetchList();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      toast.error(apiErr.response?.data?.message || 'Erro ao re-emitir NFCom');
    }
    setReemitindoId(null);
  };

  const handleReemitirMassa = async () => {
    const ids = faturasReemitir;
    if (ids.length === 0) {
      toast.error('Nenhuma nota rejeitada ou pendente nesta busca.');
      return;
    }
    if (
      !confirm(
        `Re-emitir ${ids.length} nota(s) da competencia ${fmtCompetencia(filtroCompetencia)}?\n\nEntram apenas notas rejeitadas e pendentes desta busca. Cada fatura e enviada uma vez. Notas autorizadas e canceladas nao entram.`,
      )
    ) {
      return;
    }
    setReemitindoMassa(true);
    let autorizadas = 0;
    let rejeitadas = 0;
    let erros = 0;
    for (let i = 0; i < ids.length; i++) {
      setReemitirProgresso(i + 1);
      try {
        const { data } = await emitirNfcom(ids[i]);
        if (data.autorizada) autorizadas += 1;
        else rejeitadas += 1;
      } catch {
        erros += 1;
      }
    }
    toast.success(
      `Reemissao concluida. Autorizadas: ${autorizadas}. Rejeitadas: ${rejeitadas}. Erros: ${erros}.`,
    );
    setReemitindoMassa(false);
    setReemitirProgresso(0);
    await fetchList();
    await carregarPendentes();
  };

  const handleExcluirSemFatura = async () => {
    if (!buscaSemFatura || filtroStatus !== 'rejeitada' || !filtroCompetencia) return;
    const popNome = pops.find((pop) => String(pop.id) === popLista)?.name;
    const escopoPop = popNome ? ` no POP ${popNome}` : ' em todos os POPs';
    if (
      !confirm(
        `Excluir as notas rejeitadas sem fatura da competencia ${fmtCompetencia(filtroCompetencia)}${escopoPop}?\n\nEntram somente notas rejeitadas cuja fatura nao existe nesta busca.`,
      )
    ) {
      return;
    }
    setExcluindoSemFatura(true);
    try {
      const { data } = await excluirNfcomRejeitadasSemFatura({
        competencia: filtroCompetencia,
        pop_id: popLista ? Number(popLista) : undefined,
      });
      toast.success(`${Number(data?.excluidas || 0)} nota(s) excluida(s).`);
      await fetchList();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      toast.error(apiErr.response?.data?.message || 'Erro ao excluir notas sem fatura');
    }
    setExcluindoSemFatura(false);
  };

  const handleXml = async (row: NfcomRow | PendenteRow) => {
    setXmlLoading(true);
    try {
      const { data } = await getNfcomDetail(row.id);
      const xml = data.xml_enviado || data.xml_retorno;
      if (!xml) {
        alert('XML nao disponivel para esta nota.');
        return;
      }
      setXmlModal({ open: true, xml });
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao carregar XML');
    }
    setXmlLoading(false);
  };

  const handleDownloadXml = async (row: NfcomRow) => {
    setDownloadingId(row.id);
    try {
      const res = await downloadNfcomXml(row.id);
      const filename = filenameFromDisposition(
        res.headers['content-disposition'],
        `NFCom-${row.numero}-${row.serie}.xml`,
      );
      saveBlob(res.data, filename);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao baixar XML');
    }
    setDownloadingId(null);
  };

  const handleDownloadDanfe = async (row: NfcomRow) => {
    setDownloadingDanfeId(row.id);
    try {
      const res = await downloadNfcomDanfe(row.id);
      const filename = filenameFromDisposition(
        res.headers['content-disposition'],
        `DANFE-NFCom-${row.numero}-${row.serie}.pdf`,
      );
      saveBlob(res.data, filename);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao gerar DANFE');
    }
    setDownloadingDanfeId(null);
  };

  const parseBlobError = async (data: unknown): Promise<string> => {
    if (data instanceof Blob) {
      try {
        const text = await data.text();
        const json = JSON.parse(text) as { message?: string };
        return json.message || 'Erro ao baixar ZIP';
      } catch {
        return 'Erro ao baixar ZIP';
      }
    }
    return (data as { message?: string })?.message || 'Erro ao baixar ZIP';
  };

  const handleDownloadXmlsLote = async () => {
    if (!filtroCompetencia) {
      alert('Selecione uma competencia primeiro.');
      return;
    }
    setDownloadingZip(true);
    try {
      const res = await downloadNfcomXmlsLote(filtroCompetencia);
      const filename = filenameFromDisposition(
        res.headers['content-disposition'],
        `NFCom-${filtroCompetencia}.zip`,
      );
      saveBlob(res.data, filename);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: unknown } };
      const message = await parseBlobError(apiErr.response?.data);
      alert(message);
    }
    setDownloadingZip(false);
  };

  const inp =
    'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Notas Fiscais NFCom</h1>
          <p className="mt-1 text-sm text-gray-500">Modelo 62 — Servico de Comunicacao</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handlePrepararLote}
            disabled={emitindo}
            className="flex items-center gap-2 rounded-md bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {emitindo ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            Preparar Lote
          </button>
          <button
            type="button"
            onClick={handleDownloadXmlsLote}
            disabled={downloadingZip}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
          >
            {downloadingZip ? 'Baixando...' : 'Baixar XMLs (ZIP)'}
          </button>
          <Link
            href="/configuracoes/nfcom"
            className="btn-neutral flex items-center gap-2 text-sm"
          >
            <Settings size={14} />
            Ir para Configuracoes
          </Link>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
        <div className="provix-card">
          <span className="text-sm text-gray-500">Total</span>
          <p className="mt-1 text-2xl font-bold">{stats.total}</p>
        </div>
        <div className="provix-card">
          <span className="text-sm text-gray-500">Autorizadas</span>
          <p className="mt-1 text-2xl font-bold text-green-500">{stats.autorizadas}</p>
          <ul className="mt-3 space-y-1 border-t border-gray-100 pt-3 text-sm dark:border-gray-800">
            {linhasResumo.map((linha) => (
              <li key={`aut-${linha.id}`} className="flex items-center justify-between gap-3">
                <span className="text-gray-600 dark:text-gray-400">{linha.nome}</span>
                <span className="font-medium text-green-600 dark:text-green-400">{linha.autorizadas}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="provix-card">
          <span className="text-sm text-gray-500">Rejeitadas</span>
          <p className="mt-1 text-2xl font-bold text-red-500">{stats.rejeitadas}</p>
          <ul className="mt-3 space-y-1 border-t border-gray-100 pt-3 text-sm dark:border-gray-800">
            {linhasResumo.map((linha) => (
              <li key={`rej-${linha.id}`} className="flex items-center justify-between gap-3">
                <span className="text-gray-600 dark:text-gray-400">{linha.nome}</span>
                <span className="font-medium text-red-500">{linha.rejeitadas}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="provix-card">
          <span className="text-sm text-gray-500">Pendentes</span>
          <p className="mt-1 text-2xl font-bold text-amber-500">{stats.pendentes}</p>
        </div>
        <div className="provix-card border-orange-200 bg-orange-50 dark:border-orange-900/50 dark:bg-orange-950/20">
          <span className="text-sm text-orange-700 dark:text-orange-400">Aguardando Aprovacao</span>
          <p className="mt-1 text-2xl font-bold text-orange-600 dark:text-orange-400">
            {stats.aguardandoAprovacao}
          </p>
        </div>
      </div>

      <div className="provix-table-wrap mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-200 bg-orange-50 px-4 py-3 dark:border-orange-900/40 dark:bg-orange-950/20">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-gray-900 dark:text-gray-100">Aguardando Aprovacao</h2>
              <span className="inline-flex items-center rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-medium text-orange-800 dark:bg-orange-900/40 dark:text-orange-300">
                {pendentesVisiveis.length}
              </span>
            </div>
            <select
              value={popPendente}
              onChange={(e) => {
                setPopPendente(e.target.value);
                setSelecionados([]);
              }}
              className="min-w-[180px] px-3 py-1.5 rounded-lg border border-orange-200 bg-white text-sm focus:ring-2 focus:ring-primary focus:outline-none dark:border-orange-900 dark:bg-gray-800"
              aria-label="POP das notas aguardando aprovacao"
            >
              <option value="">Todos os POPs</option>
              {pops.map((pop) => (
                <option key={pop.id} value={String(pop.id)}>
                  {pop.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300">
              <input
                type="checkbox"
                checked={semFaturaPendente}
                onChange={(e) => {
                  setSemFaturaPendente(e.target.checked);
                  setSelecionados([]);
                }}
                disabled={carregandoPendentes || aprovandoLoteAtivo}
                className="rounded border-gray-300"
              />
              Sem Fatura
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleAprovarLote(true)}
              disabled={selecionados.length === 0 || aprovandoLoteAtivo || aprovando}
              className="flex items-center gap-1.5 rounded-md border border-orange-300 bg-white px-3 py-1.5 text-sm font-medium text-orange-800 hover:bg-orange-50 disabled:opacity-50 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-300"
            >
              {aprovandoLoteAtivo ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <CheckCircle2 size={14} />
              )}
              Aprovar Selecionadas
            </button>
            <button
              type="button"
              onClick={() => handleAprovarLote(false)}
              disabled={pendentesVisiveis.length === 0 || aprovandoLoteAtivo || aprovando}
              className="flex items-center gap-1.5 rounded-md bg-[#DC2626] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
            >
              {aprovandoLoteAtivo ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <CheckCircle2 size={14} />
              )}
              Aprovar Todas
            </button>
          </div>
        </div>
        <table className="provix-table">
          <thead>
            <tr>
              <th className="w-10">
                <input
                  type="checkbox"
                  checked={
                    pendentesVisiveis.length > 0 &&
                    selecionados.length === pendentesVisiveis.length
                  }
                  onChange={toggleSelecionarTodos}
                  disabled={pendentesVisiveis.length === 0 || aprovandoLoteAtivo}
                  className="rounded border-gray-300"
                />
              </th>
              <th className="p-3 text-left font-medium text-gray-500">Cliente</th>
              <th className="p-3 text-left font-medium text-gray-500">CPF/CNPJ</th>
              <th className="p-3 text-left font-medium text-gray-500">Competencia</th>
              <th className="p-3 text-right font-medium text-gray-500">Valor</th>
              <th className="p-3 text-left font-medium text-gray-500">Chave</th>
              <th className="p-3 text-left font-medium text-gray-500">Acoes</th>
            </tr>
          </thead>
          <tbody>
            {carregandoPendentes ? (
              <tr>
                <td colSpan={7} className="p-4">
                  <div className="h-4 animate-pulse rounded bg-gray-100 dark:bg-gray-800" />
                </td>
              </tr>
            ) : pendentesVisiveis.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-gray-500">
                  {semFaturaPendente
                    ? 'Nenhuma NFCom sem fatura aguardando aprovacao neste filtro.'
                    : popPendente
                      ? 'Nenhuma NFCom aguardando aprovacao neste POP.'
                      : 'Nenhuma NFCom aguardando aprovacao.'}
                </td>
              </tr>
            ) : (
              pendentesVisiveis.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-gray-100 last:border-0 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-[#0a0a0a]"
                >
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={selecionados.includes(row.id)}
                      onChange={() => toggleSelecionado(row.id)}
                      disabled={aprovandoLoteAtivo || aprovando}
                      className="rounded border-gray-300"
                    />
                  </td>
                  <td className="p-3 font-medium">{row.client_name || '—'}</td>
                  <td className="p-3 text-gray-500">{fmtDoc(row.cpf_cnpj)}</td>
                  <td className="p-3">{fmtCompetencia(row.competencia)}</td>
                  <td className="p-3 text-right font-medium">{fmtMoney(row.valor)}</td>
                  <td className="p-3 font-mono text-xs text-gray-500" title={row.chave_acesso || ''}>
                    {fmtChaveParcial(row.chave_acesso)}
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleXml(row)}
                        disabled={xmlLoading}
                        className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                      >
                        Ver XML
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAprovar(row)}
                        disabled={aprovando || aprovandoLoteAtivo}
                        className="rounded-md border border-[#DC2626]/30 bg-red-50 px-2 py-0.5 text-xs text-[#DC2626] hover:bg-red-100 dark:border-red-900 dark:bg-red-950/30"
                      >
                        {aprovando ? '...' : 'Aprovar'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="provix-table-wrap">
        <div className="flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[160px] flex-1">
            <label className="mb-1 block text-sm font-medium text-gray-600 dark:text-gray-400">Competencia</label>
            <input
              type="month"
              value={filtroCompetencia}
              onChange={(e) => setFiltroCompetencia(e.target.value)}
              className={inp}
            />
          </div>
          <div className="min-w-[160px] flex-1">
            <label className="mb-1 block text-sm font-medium text-gray-600 dark:text-gray-400">Status</label>
            <select
              value={filtroStatus}
              onChange={(e) => {
                const value = e.target.value;
                setFiltroStatus(value);
                if (value !== 'rejeitada') {
                  setSemFatura(false);
                  setBuscaSemFatura(false);
                }
              }}
              className={inp}
            >
              <option value="">Todos</option>
              <option value="pendente">Pendente</option>
              <option value="pendente_aprovacao">Aguardando Aprovacao</option>
              <option value="autorizada">Autorizada</option>
              <option value="rejeitada">Rejeitada</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </div>
          <div className="min-w-[160px] flex-1">
            <label className="mb-1 block text-sm font-medium text-gray-600 dark:text-gray-400">POP</label>
            <select
              value={popLista}
              onChange={(e) => setPopLista(e.target.value)}
              className={inp}
            >
              <option value="">Todos os POPs</option>
              {pops.map((pop) => (
                <option key={pop.id} value={String(pop.id)}>
                  {pop.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={fetchList}
            disabled={loading}
            className="flex items-center gap-2 rounded-md bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            Buscar
          </button>
          <button
            type="button"
            onClick={handleReemitirMassa}
            disabled={reemitindoMassa || loading || faturasReemitir.length === 0}
            className="rounded-md border border-[#DC2626] px-4 py-2 text-sm font-medium text-[#DC2626] hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950/30"
          >
            {reemitindoMassa
              ? `Re-emitindo ${reemitirProgresso}/${faturasReemitir.length}`
              : `Re-emitir em massa${faturasReemitir.length ? ` (${faturasReemitir.length})` : ''}`}
          </button>
          {filtroStatus === 'rejeitada' && (
            <label className="flex items-center gap-2 pb-2 text-sm font-medium text-gray-600 dark:text-gray-400">
              <input
                type="checkbox"
                checked={semFatura}
                onChange={(e) => {
                  const marcado = e.target.checked;
                  setSemFatura(marcado);
                  if (!marcado) setBuscaSemFatura(false);
                }}
                disabled={loading || excluindoSemFatura}
              />
              Sem Fatura
            </label>
          )}
          {buscaSemFatura && (
            <button
              type="button"
              onClick={handleExcluirSemFatura}
              disabled={excluindoSemFatura || loading || reemitindoMassa || nfcoms.length === 0}
              className="rounded-md border border-[#DC2626] px-4 py-2 text-sm font-medium text-[#DC2626] hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950/30"
            >
              {excluindoSemFatura ? 'Excluindo...' : 'Excluir notas'}
            </button>
          )}
        </div>
        {highlightInvoiceId ? (
          <div className="flex items-center justify-between border-t border-gray-100 bg-green-50 px-4 py-2 text-sm text-green-800 dark:border-gray-800 dark:bg-green-950/30 dark:text-green-300">
            <span>Destacando a NFCom da fatura {highlightInvoiceId}.</span>
            <button
              type="button"
              onClick={() => setHighlightInvoiceId(null)}
              className="text-xs underline"
            >
              Limpar destaque
            </button>
          </div>
        ) : null}
        <table className="provix-table">
          <thead>
            <tr>
              <th>Cliente</th>
              <th>CPF/CNPJ</th>
              <th>Competencia</th>
              <th>Numero/Serie</th>
              <th className="text-right">Valor</th>
              <th>Status</th>
              <th>Tipo</th>
              <th>Emitida em</th>
              <th>Acoes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="p-4">
                  <div className="h-4 animate-pulse rounded bg-gray-100 dark:bg-gray-800" />
                </td>
              </tr>
            ) : nfcoms.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-8 text-center text-gray-500">
                  <FileText size={40} className="mx-auto mb-2 opacity-50" />
                  Nenhuma NFCom encontrada nesta competencia.
                </td>
              </tr>
            ) : (
              nfcoms.map((row) => (
                <tr
                  key={row.id}
                  id={
                    highlightInvoiceId && row.invoice_id === highlightInvoiceId
                      ? `nfcom-invoice-${row.invoice_id}`
                      : undefined
                  }
                  className={
                    highlightInvoiceId && row.invoice_id === highlightInvoiceId
                      ? 'border-b border-green-200 bg-green-50 last:border-0 dark:border-green-900 dark:bg-green-950/30'
                      : 'border-b border-gray-100 last:border-0 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-[#0a0a0a]'
                  }
                >
                  <td className="p-3 font-medium">{row.client_name || '—'}</td>
                  <td className="p-3 text-gray-500">{fmtDoc(row.cpf_cnpj)}</td>
                  <td className="p-3">{fmtCompetencia(row.competencia)}</td>
                  <td className="p-3">
                    {row.numero}/{row.serie}
                  </td>
                  <td className="p-3 text-right font-medium">{fmtMoney(row.valor)}</td>
                  <td className="p-3">
                    <NfcomStatusBadge status={row.status} />
                  </td>
                  <td className="p-3 text-gray-500">{fmtTipo(row.tipo)}</td>
                  <td className="p-3 text-gray-500">{fmtDateTime(row.emitida_at)}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {(row.status === 'autorizada' || row.status === 'cancelada') && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDownloadDanfe(row)}
                            disabled={downloadingDanfeId === row.id}
                            className="rounded-md border border-[#DC2626]/30 bg-red-50 px-2 py-0.5 text-xs text-[#DC2626] hover:bg-red-100 dark:border-red-900 dark:bg-red-950/30"
                          >
                            {downloadingDanfeId === row.id ? '...' : 'DANFE'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadXml(row)}
                            disabled={downloadingId === row.id}
                            className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                          >
                            {downloadingId === row.id ? '...' : 'Baixar XML'}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleXml(row)}
                        disabled={xmlLoading}
                        className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                      >
                        Ver XML
                      </button>
                      {row.status === 'autorizada' && (
                        <button
                          type="button"
                          onClick={() => handleCancelar(row)}
                          disabled={cancelandoId === row.id}
                          className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs text-[#DC2626] hover:bg-red-100 dark:border-red-900 dark:bg-red-950/30"
                        >
                          {cancelandoId === row.id ? '...' : 'Cancelar'}
                        </button>
                      )}
                      {(row.status === 'rejeitada' || row.status === 'pendente') && (
                        <button
                          type="button"
                          onClick={() => handleReemitir(row)}
                          disabled={reemitindoId === row.id || reemitindoMassa || buscaSemFatura}
                          className="text-xs text-[#DC2626] hover:underline disabled:opacity-50"
                        >
                          {reemitindoId === row.id ? 'Emitindo...' : 'Re-emitir'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {calendario && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !aprovando && !aprovandoLoteAtivo) setCalendario(null);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <h3 className="text-lg font-semibold">Data de emissao</h3>
            <p className="mt-2 text-sm text-gray-500">
              {calendario.ids.length === 1
                ? 'Esta nota e de um mes anterior. Escolha o mes e o dia da emissao. A competencia da fatura permanece a mesma.'
                : calendario.atrasadas === calendario.ids.length
                  ? `${calendario.atrasadas} notas sao de meses anteriores. A data escolhida vale para todas. A competencia de cada fatura permanece a mesma.`
                  : `${calendario.atrasadas} notas sao de meses anteriores e recebem a data escolhida. As notas do mes atual seguem com a data de hoje.`}
            </p>
            <label className="mb-1 mt-4 block text-sm font-medium text-gray-600 dark:text-gray-400" htmlFor="nfcom-data-emissao">
              Mes e dia
            </label>
            <input
              id="nfcom-data-emissao"
              type="date"
              value={calendario.data}
              onChange={(e) => setCalendario({ ...calendario, data: e.target.value })}
              className={`${inp} dark:[color-scheme:dark]`}
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCalendario(null)}
                disabled={aprovando || aprovandoLoteAtivo}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm dark:border-gray-700 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarDataEmissao}
                disabled={!calendario.data || aprovando || aprovandoLoteAtivo}
                className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
              >
                Aprovar e transmitir
              </button>
            </div>
          </div>
        </div>
      )}

      {xmlModal.open && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setXmlModal({ open: false, xml: '' });
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111]">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-gray-800">
              <h3 className="font-semibold">XML da NFCom</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(xmlModal.xml);
                    alert('XML copiado!');
                  }}
                  className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs dark:border-gray-700"
                >
                  Copiar
                </button>
                <button
                  type="button"
                  onClick={() => setXmlModal({ open: false, xml: '' })}
                  className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-medium text-white"
                >
                  Fechar
                </button>
              </div>
            </div>
            <pre className="overflow-auto p-4 text-xs text-gray-800 dark:text-gray-200 whitespace-pre-wrap break-all">
              {xmlModal.xml}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NfcomPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Loader2 className="animate-spin text-gray-400" />
        </div>
      }
    >
      <NfcomPageContent />
    </Suspense>
  );
}
