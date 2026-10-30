'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  getNfcomSettings,
  getNfcomStatusServico,
  updateNfcomSettings,
  uploadNfcomCertificado,
} from '@/lib/api';
import { getPops, updatePop } from '@/lib/network-api';

type PopRow = {
  id: number;
  name: string;
  city?: string | null;
  emite_nfcom?: number | boolean;
};

type NfcomSettings = {
  id?: number;
  nfcom_ativo?: number | boolean;
  nfcom_aprovacao_automatica?: number | boolean;
  nfcom_ambiente?: string;
  nfcom_serie?: string;
  nfcom_regime?: string;
  nfcom_aliquota_icms?: string | number;
  nfcom_aliquota_pis?: string | number;
  nfcom_aliquota_cofins?: string | number;
  nfcom_cclass?: string | null;
  nfcom_cfop?: string;
  nfcom_inscricao_estadual?: string | null;
  nfcom_mensagem_contribuinte?: string | null;
  cert_senha_configured?: number | boolean;
};

type SvrsStatus = {
  online: boolean;
  cstat?: string;
  xmotivo?: string;
  erro?: string;
};

export default function NfcomConfigPage() {
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState<'habilitacao' | 'fiscal' | 'certificado' | null>(null);
  const [settings, setSettings] = useState<NfcomSettings>({});
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certSenha, setCertSenha] = useState('');
  const [statusSvrs, setStatusSvrs] = useState<SvrsStatus | null>(null);
  const [testando, setTestando] = useState(false);
  const [pops, setPops] = useState<PopRow[]>([]);
  const [salvandoPopId, setSalvandoPopId] = useState<number | null>(null);

  const [habilitacao, setHabilitacao] = useState({
    nfcom_ativo: false,
    nfcom_aprovacao_automatica: false,
    nfcom_ambiente: 'homologacao',
    nfcom_serie: '1',
    nfcom_regime: 'simples',
  });

  const [fiscal, setFiscal] = useState({
    nfcom_inscricao_estadual: '',
    nfcom_aliquota_icms: '',
    nfcom_aliquota_pis: '',
    nfcom_aliquota_cofins: '',
    nfcom_cfop: '5307',
    nfcom_cclass: '',
    nfcom_mensagem_contribuinte: '',
  });

  useEffect(() => {
    getNfcomSettings()
      .then((r) => {
        const d = r.data as NfcomSettings;
        setSettings(d || {});
        setHabilitacao({
          nfcom_ativo: !!d?.nfcom_ativo,
          nfcom_aprovacao_automatica: !!d?.nfcom_aprovacao_automatica,
          nfcom_ambiente: d?.nfcom_ambiente || 'homologacao',
          nfcom_serie: d?.nfcom_serie || '1',
          nfcom_regime: d?.nfcom_regime || 'simples',
        });
        setFiscal({
          nfcom_inscricao_estadual: d?.nfcom_inscricao_estadual || '',
          nfcom_aliquota_icms: d?.nfcom_aliquota_icms != null ? String(d.nfcom_aliquota_icms) : '',
          nfcom_aliquota_pis: d?.nfcom_aliquota_pis != null ? String(d.nfcom_aliquota_pis) : '',
          nfcom_aliquota_cofins: d?.nfcom_aliquota_cofins != null ? String(d.nfcom_aliquota_cofins) : '',
          nfcom_cfop: d?.nfcom_cfop || '5307',
          nfcom_cclass: d?.nfcom_cclass || '',
          nfcom_mensagem_contribuinte: d?.nfcom_mensagem_contribuinte || '',
        });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    getPops()
      .then((r) => setPops(Array.isArray(r.data) ? r.data : []))
      .catch(() => setPops([]));
  }, []);

  const handleTogglePopEmiteNfcom = async (pop: PopRow, emite: boolean) => {
    setSalvandoPopId(pop.id);
    try {
      const { data } = await updatePop(String(pop.id), { emiteNfcom: emite });
      setPops((prev) => prev.map((p) => (p.id === pop.id ? { ...p, ...data } : p)));
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao salvar emissao NFCom do POP');
    }
    setSalvandoPopId(null);
  };

  const inp =
    'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  const btnSalvar =
    'px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2';

  const handleSalvarHabilitacao = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando('habilitacao');
    try {
      const { data } = await updateNfcomSettings({
        nfcom_ativo: habilitacao.nfcom_ativo,
        nfcom_aprovacao_automatica: habilitacao.nfcom_aprovacao_automatica,
        nfcom_ambiente: habilitacao.nfcom_ambiente,
        nfcom_serie: habilitacao.nfcom_serie,
        nfcom_regime: habilitacao.nfcom_regime,
      });
      setSettings(data);
      alert('Configuracoes de habilitacao salvas com sucesso!');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao salvar');
    }
    setSalvando(null);
  };

  const handleSalvarFiscal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando('fiscal');
    try {
      const { data } = await updateNfcomSettings({
        nfcom_inscricao_estadual: fiscal.nfcom_inscricao_estadual || undefined,
        nfcom_aliquota_icms: fiscal.nfcom_aliquota_icms !== '' ? Number(fiscal.nfcom_aliquota_icms) : undefined,
        nfcom_aliquota_pis: fiscal.nfcom_aliquota_pis !== '' ? Number(fiscal.nfcom_aliquota_pis) : undefined,
        nfcom_aliquota_cofins: fiscal.nfcom_aliquota_cofins !== '' ? Number(fiscal.nfcom_aliquota_cofins) : undefined,
        nfcom_cfop: fiscal.nfcom_cfop || undefined,
        nfcom_cclass: fiscal.nfcom_cclass || undefined,
        nfcom_mensagem_contribuinte: fiscal.nfcom_mensagem_contribuinte || undefined,
      });
      setSettings(data);
      alert('Dados fiscais salvos com sucesso!');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao salvar');
    }
    setSalvando(null);
  };

  const handleTestarSvrs = async () => {
    setTestando(true);
    setStatusSvrs(null);
    try {
      const { data } = await getNfcomStatusServico(habilitacao.nfcom_ambiente);
      setStatusSvrs(data);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      setStatusSvrs({ online: false, erro: apiErr.response?.data?.message || 'Erro ao testar conexao' });
    }
    setTestando(false);
  };

  const handleEnviarCertificado = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certFile) {
      alert('Selecione o arquivo do certificado (.pfx ou .p12)');
      return;
    }
    if (!certSenha) {
      alert('Informe a senha do certificado');
      return;
    }
    setSalvando('certificado');
    try {
      await uploadNfcomCertificado(certFile, certSenha);
      const { data } = await updateNfcomSettings({ nfcom_cert_senha: certSenha });
      setSettings(data);
      setCertFile(null);
      setCertSenha('');
      alert('Certificado enviado com sucesso!');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      alert(apiErr.response?.data?.message || 'Erro ao enviar certificado');
    }
    setSalvando(null);
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="animate-spin text-[#DC2626]" />
      </div>
    );
  }

  const certConfigurado = !!settings.cert_senha_configured;

  return (
    <div>
      <h1 className="text-2xl font-bold mb-2">Configuracao NFCom</h1>
      <p className="text-sm text-gray-500 mb-6">
        Parametros fiscais e certificado digital para emissao de Nota Fiscal de Comunicacao (NFCom).
      </p>

      <div className="mb-8 max-w-3xl">
        <Link
          href="/configuracoes/nfcom/grupos-fiscais"
          className="block rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#111111] p-4 hover:border-[#DC2626] transition-colors"
        >
          <h2 className="text-sm font-semibold text-[#DC2626]">Grupos Fiscais NFCom</h2>
          <p className="text-xs text-gray-500 mt-1">
            Configure regras de tributacao por regime e tipo de servico (ICMS, PIS/COFINS, IBS/CBS).
          </p>
        </Link>
      </div>

      <div className="max-w-3xl space-y-8">
        <section>
          <h2 className="text-sm font-semibold text-[#DC2626] mb-3">Emissao por Localidade</h2>
          <p className="text-sm text-gray-500 mb-4">
            Defina por POP (localidade) se contratos daquela regiao podem emitir NFCom. Contratos sem POP
            associado nao sao bloqueados por esta regra.
          </p>
          {pops.length === 0 ? (
            <p className="text-sm text-gray-500 border border-dashed border-gray-300 dark:border-gray-700 rounded-lg p-4">
              Nenhum POP cadastrado. Cadastre em Rede &gt; POPs antes de configurar a emissao por localidade.
            </p>
          ) : (
            <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800">
                    <th className="text-left p-3 font-medium text-gray-600 dark:text-gray-400">POP</th>
                    <th className="text-left p-3 font-medium text-gray-600 dark:text-gray-400">Cidade</th>
                    <th className="text-right p-3 font-medium text-gray-600 dark:text-gray-400">Emite NFCom</th>
                  </tr>
                </thead>
                <tbody>
                  {pops.map((pop) => {
                    const emite = pop.emite_nfcom !== 0 && pop.emite_nfcom !== false;
                    const busy = salvandoPopId === pop.id;
                    return (
                      <tr
                        key={pop.id}
                        className="border-b border-gray-100 dark:border-gray-800 last:border-0"
                      >
                        <td className="p-3 font-medium">{pop.name}</td>
                        <td className="p-3 text-gray-500">{pop.city || '—'}</td>
                        <td className="p-3 text-right">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={emite}
                              disabled={busy}
                              onChange={(e) => handleTogglePopEmiteNfcom(pop, e.target.checked)}
                              className="rounded border-gray-300 text-[#DC2626] focus:ring-primary disabled:opacity-50"
                            />
                            <span className="text-xs text-gray-500">{busy ? 'Salvando...' : emite ? 'Sim' : 'Nao'}</span>
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section>
          <h2 className="text-sm font-semibold text-[#DC2626] mb-3">Habilitacao</h2>
          <form onSubmit={handleSalvarHabilitacao} className="space-y-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={habilitacao.nfcom_ativo}
                onChange={(e) => setHabilitacao({ ...habilitacao, nfcom_ativo: e.target.checked })}
              />
              Habilitar emissao de NFCom
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={habilitacao.nfcom_aprovacao_automatica}
                onChange={(e) =>
                  setHabilitacao({ ...habilitacao, nfcom_aprovacao_automatica: e.target.checked })
                }
              />
              <span>
                Aprovação automática
                <span className="block text-xs text-gray-500">
                  Marcada, a NFCom gerada é aprovada e enviada à SEFAZ. Desmarcada, fica aguardando aprovação.
                </span>
              </span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Ambiente</label>
                <select
                  value={habilitacao.nfcom_ambiente}
                  onChange={(e) => setHabilitacao({ ...habilitacao, nfcom_ambiente: e.target.value })}
                  className={inp}
                >
                  <option value="homologacao">Homologacao</option>
                  <option value="producao">Producao</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Serie</label>
                <input
                  value={habilitacao.nfcom_serie}
                  onChange={(e) => setHabilitacao({ ...habilitacao, nfcom_serie: e.target.value.slice(0, 3) })}
                  maxLength={3}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Regime Tributario</label>
                <select
                  value={habilitacao.nfcom_regime}
                  onChange={(e) => setHabilitacao({ ...habilitacao, nfcom_regime: e.target.value })}
                  className={inp}
                >
                  <option value="simples">Simples Nacional</option>
                  <option value="presumido">Lucro Presumido</option>
                  <option value="real">Lucro Real</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleTestarSvrs}
                disabled={testando}
                className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm disabled:opacity-50"
              >
                {testando ? 'Testando...' : 'Testar conexao SVRS'}
              </button>
              {statusSvrs && (
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${
                    statusSvrs.online
                      ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                      : 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                  }`}
                >
                  {statusSvrs.online
                    ? `Online${statusSvrs.cstat ? ` — cStat ${statusSvrs.cstat}` : ''}${statusSvrs.xmotivo ? ` — ${statusSvrs.xmotivo}` : ''}`
                    : `Offline${statusSvrs.erro ? ` — ${statusSvrs.erro}` : statusSvrs.xmotivo ? ` — ${statusSvrs.xmotivo}` : ''}${statusSvrs.cstat ? ` (cStat ${statusSvrs.cstat})` : ''}`}
                </span>
              )}
            </div>
            <div className="pt-4 border-t border-gray-200 dark:border-gray-700">
              <button type="submit" disabled={salvando === 'habilitacao'} className={btnSalvar}>
                {salvando === 'habilitacao' && <Loader2 size={14} className="animate-spin" />}
                Salvar habilitacao
              </button>
            </div>
          </form>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-[#DC2626] mb-3">Dados Fiscais</h2>
          <form onSubmit={handleSalvarFiscal} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">Inscricao Estadual do Provedor</label>
                <input
                  value={fiscal.nfcom_inscricao_estadual}
                  onChange={(e) => setFiscal({ ...fiscal, nfcom_inscricao_estadual: e.target.value })}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Aliquota ICMS (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={fiscal.nfcom_aliquota_icms}
                  onChange={(e) => setFiscal({ ...fiscal, nfcom_aliquota_icms: e.target.value })}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Aliquota PIS (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={fiscal.nfcom_aliquota_pis}
                  onChange={(e) => setFiscal({ ...fiscal, nfcom_aliquota_pis: e.target.value })}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Aliquota COFINS (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={fiscal.nfcom_aliquota_cofins}
                  onChange={(e) => setFiscal({ ...fiscal, nfcom_aliquota_cofins: e.target.value })}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">CFOP</label>
                <input
                  value={fiscal.nfcom_cfop}
                  onChange={(e) => setFiscal({ ...fiscal, nfcom_cfop: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                  maxLength={4}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Codigo de Classificacao (cClass)</label>
                <input
                  value={fiscal.nfcom_cclass}
                  onChange={(e) => setFiscal({ ...fiscal, nfcom_cclass: e.target.value })}
                  className={inp}
                  placeholder="0100401"
                />
                <p className="mt-1 text-xs text-gray-500">
                  Assinatura SCM: 0100401. Consulte a tabela SVRS (dfe-portal.svrs.rs.gov.br/NFCom/tabelacclass).
                </p>
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">
                  Area do Contribuinte (texto livre — aparece no DANFE)
                </label>
                <textarea
                  rows={4}
                  value={fiscal.nfcom_mensagem_contribuinte}
                  onChange={(e) => setFiscal({ ...fiscal, nfcom_mensagem_contribuinte: e.target.value })}
                  className={inp}
                  placeholder="Ex: Apos vencimento cobrar multa de 2% e juros de 0,033% ao dia."
                />
              </div>
            </div>
            <div className="pt-4 border-t border-gray-200 dark:border-gray-700">
              <button type="submit" disabled={salvando === 'fiscal'} className={btnSalvar}>
                {salvando === 'fiscal' && <Loader2 size={14} className="animate-spin" />}
                Salvar Dados Fiscais
              </button>
            </div>
          </form>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-[#DC2626] mb-3">Certificado Digital A1</h2>
          <form autoComplete="off" onSubmit={handleEnviarCertificado} className="space-y-4">
            <p className="text-sm text-gray-500">
              O certificado A1 (.pfx) e o mesmo utilizado para assinar documentos fiscais. Deve ser o certificado e-CNPJ da empresa.
            </p>
            {certConfigurado && (
              <p className="text-xs text-gray-500">
                Certificado configurado. Envie novo arquivo apenas para substituir.
              </p>
            )}
            <div>
              <label className="block text-sm font-medium mb-1">Arquivo do certificado</label>
              <input
                type="file"
                name="nfcom-cert-file"
                autoComplete="off"
                accept=".pfx,.p12"
                onChange={(e) => setCertFile(e.target.files?.[0] || null)}
                className="text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="nfcom-cert-password">
                Senha do certificado
              </label>
              <input
                type="text"
                name="nfcom-cert-username"
                autoComplete="username"
                tabIndex={-1}
                aria-hidden="true"
                value=""
                readOnly
                className="sr-only"
              />
              <input
                id="nfcom-cert-password"
                type="password"
                autoComplete="new-password"
                name="nfcom-cert-password"
                value={certSenha}
                onChange={(e) => setCertSenha(e.target.value)}
                className={inp}
              />
            </div>
            <div className="pt-4 border-t border-gray-200 dark:border-gray-700">
              <button type="submit" disabled={salvando === 'certificado'} className={btnSalvar}>
                {salvando === 'certificado' && <Loader2 size={14} className="animate-spin" />}
                Enviar Certificado
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
