'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createContractModel } from '@/lib/contract-models-api';
import VariablesHelper from '@/components/contract-models/VariablesHelper';

const DEFAULT_CONTRACT = `<h1>Contrato de Prestação de Serviços de Conexão à Internet</h1>
<p><strong>CONTRATO - Nº CLIENTE_CONTRATO_ID</strong></p>
<p>A <strong>EMPRESA_NOME</strong>, inscrita no CNPJ sob nº <strong>EMPRESA_CNPJ</strong>, com sede a <strong>EMPRESA_ENDERECO - EMPRESA_BAIRRO - EMPRESA_CIDADE/EMPRESA_UF</strong>, adotada pelo nome fantasia <strong>EMPRESA_FANTASIA</strong>, doravante designada simplesmente <strong>CONTRATADA</strong>, e do outro lado, <strong>CLIENTE_NOME</strong>, residente à <strong>SERVICO_ENDERECO - SERVICO_BAIRRO - SERVICO_CIDADE/SERVICO_UF</strong>, CPF sob nº <strong>CLIENTE_CPFCNPJ</strong>, doravante denominado simplesmente <strong>CONTRATANTE</strong>, resolvem celebrar o presente <strong>Contrato de Prestação de Serviços de Conexão à Internet</strong>.</p>
<h2>CLÁUSULA PRIMEIRA – DO OBJETO</h2>
<p>A CONTRATADA obriga-se a entregar ao CONTRATANTE o serviço de conexão à rede INTERNET via Fibra Óptica.</p>
<h2>CLÁUSULA QUINTA – DOS CRITÉRIOS DE COBRANÇA</h2>
<p>O CONTRATANTE pagará à EMPRESA_FANTASIA o valor mensal de R$ PLANO_VALOR de acordo com o plano contratado.</p>
<h2>CLÁUSULA DÉCIMA TERCEIRA – DO FORO</h2>
<p>Para dirimir quaisquer dúvidas, as partes elegem o Foro da Comarca de EMPRESA_CIDADE.</p>
<p><strong>EMPRESA_CIDADE/EMPRESA_UF, DATA_CONTRATO</strong></p>`;

const DEFAULT_ADHESION = `<h1>TERMO DE ADESÃO</h1>
<p><strong>N° CLIENTE_CONTRATO_ID</strong></p>
<table><tr><td><strong>EMPRESA_NOME</strong></td></tr><tr><td><strong>CNPJ:</strong> EMPRESA_CNPJ</td></tr><tr><td>EMPRESA_ENDERECO EMPRESA_BAIRRO - EMPRESA_CIDADE/EMPRESA_UF</td></tr><tr><td><strong>Fone:</strong> EMPRESA_TELEFONE - EMPRESA_MAIL</td></tr></table>
<h2>DADOS DO ASSINANTE</h2>
<table><tr><td colspan="2">NOME: <strong>CLIENTE_NOME</strong></td></tr><tr><td>CPF: <strong>CLIENTE_CPFCNPJ</strong></td><td>RG: <strong>CLIENTE_RGIE</strong></td></tr><tr><td>CONTATO: <strong>CLIENTE_TELEFONES</strong></td><td>E-MAIL: <strong>CLIENTE_EMAIL</strong></td></tr><tr><td colspan="2">ENDEREÇO: <strong>SERVICO_ENDERECO</strong>, Nº <strong>SERVICO_NUMERO</strong> - <strong>SERVICO_BAIRRO</strong> CEP: <strong>SERVICO_CEP</strong> - <strong>SERVICO_CIDADE/SERVICO_UF</strong></td></tr><tr><td colspan="2">PONTO DE REFERÊNCIA: <strong>SERVICO_PONTOREFERENCIA</strong></td></tr></table>
<h2>SERVIÇO(S) CONTRATADO(S)</h2>
<table><tr><td>PLANO: <strong>PLANO_DESCRICAO</strong></td><td>UPLOAD: <strong>PLANO_UPLOAD_VELOCIDADE</strong> / DOWNLOAD: <strong>PLANO_DOWNLOAD_VELOCIDADE</strong></td></tr><tr><td>DIA VENCIMENTO: <strong>COBRANCA_DIAVENCIMENTO</strong></td><td>LOGIN: <strong>SERVICO_LOGIN</strong></td></tr><tr><td>VALOR MENSAL: <strong>R$ PLANO_VALOR</strong></td><td>SENHA: <strong>SERVICO_PASSWORD</strong></td></tr><tr><td colspan="2">EQUIPAMENTOS: <strong>TIPO_EQUIPAMENTO</strong></td></tr></table>
<p><strong>EMPRESA_CIDADE/EMPRESA_UF, DATA_CONTRATO</strong></p>
<p><strong>CLIENTE_NOME</strong> CPF: <strong>CLIENTE_CPFCNPJ</strong></p>`;

export default function NovoModeloPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'residencial', contractContent: '', adhesionContent: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true);
    try { await createContractModel(form); router.push('/financeiro/contratos'); }
    catch (err: any) { alert(err.response?.data?.message || 'Erro'); setLoading(false); }
  };

  const inp = "w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none";

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Novo Modelo de Contrato</h1>
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div><label className="block text-sm font-medium mb-1">Nome *</label><input required value={form.name} onChange={e => setForm({...form, name: e.target.value})} className={inp} /></div>
          <div><label className="block text-sm font-medium mb-1">Tipo</label><select value={form.type} onChange={e => setForm({...form, type: e.target.value})} className={inp}><option value="residencial">Residencial</option><option value="empresarial">Empresarial</option><option value="rural">Rural</option><option value="outros">Outros</option></select></div>
        </div>

        <button type="button" onClick={() => setForm({...form, contractContent: DEFAULT_CONTRACT, adhesionContent: DEFAULT_ADHESION})} className="mb-4 px-3 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">
          Usar modelo padrão
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div>
              <label className="block text-sm font-semibold mb-2 text-primary">Contrato de Prestação de Serviços</label>
              <textarea value={form.contractContent} onChange={e => setForm({...form, contractContent: e.target.value})} rows={16} placeholder="Cole ou escreva o HTML do contrato aqui..." className={`${inp} font-mono text-xs`} />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-2 text-primary">Termo de Adesão</label>
              <textarea value={form.adhesionContent} onChange={e => setForm({...form, adhesionContent: e.target.value})} rows={16} placeholder="Cole ou escreva o HTML do termo de adesão aqui..." className={`${inp} font-mono text-xs`} />
            </div>
          </div>
          <div className="lg:col-span-1"><VariablesHelper /></div>
        </div>

        <div className="flex gap-3 mt-6 pt-4 border-t border-gray-200 dark:border-gray-700">
          <button type="button" onClick={() => router.push('/financeiro/contratos')} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
          <button type="submit" disabled={loading} className="px-6 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2">{loading && <Loader2 size={14} className="animate-spin" />}Salvar modelo</button>
        </div>
      </form>
    </div>
  );
}
