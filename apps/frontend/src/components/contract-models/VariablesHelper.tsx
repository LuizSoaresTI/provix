'use client';
import { useState } from 'react';

const groups = [
  { label: '📋 Empresa', vars: ['EMPRESA_NOME','EMPRESA_FANTASIA','EMPRESA_CNPJ','EMPRESA_ENDERECO','EMPRESA_BAIRRO','EMPRESA_CIDADE','EMPRESA_UF','EMPRESA_TELEFONE','EMPRESA_MAIL','EMPRESA_SITE'] },
  { label: '👤 Cliente', vars: ['CLIENTE_NOME','CLIENTE_CPFCNPJ','CLIENTE_RGIE','CLIENTE_TELEFONES','CLIENTE_EMAIL'] },
  { label: '📍 Endereço', vars: ['SERVICO_ENDERECO','SERVICO_NUMERO','SERVICO_BAIRRO','SERVICO_CEP','SERVICO_CIDADE','SERVICO_UF','SERVICO_COMPLEMENTO','SERVICO_PONTOREFERENCIA'] },
  { label: '📦 Plano', vars: ['PLANO_DESCRICAO','PLANO_DOWNLOAD_VELOCIDADE','PLANO_UPLOAD_VELOCIDADE','PLANO_VALOR','COBRANCA_DIAVENCIMENTO','SERVICO_LOGIN','SERVICO_PASSWORD','SERVICO_MODOAQUISICAO','TIPO_EQUIPAMENTO'] },
  { label: '💰 Financeiro', vars: ['PLANO_VDESCONTO','PLANO_VVALOR','SERVICO_INSTALACAO_VALOR','FIDELIDADE_BENEFICIOS'] },
  { label: '📄 Contrato', vars: ['CLIENTE_CONTRATO_ID','DATA_CONTRATO'] },
];

export default function VariablesHelper() {
  const [copied, setCopied] = useState('');

  const copy = (v: string) => {
    navigator.clipboard.writeText(v);
    setCopied(v);
    setTimeout(() => setCopied(''), 1500);
  };

  return (
    <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-4 h-full overflow-y-auto">
      <h3 className="text-sm font-semibold mb-3">Variáveis disponíveis</h3>
      <p className="text-xs text-gray-500 mb-3">Clique para copiar</p>
      {groups.map(g => (
        <div key={g.label} className="mb-4">
          <p className="text-xs font-medium text-gray-500 mb-1">{g.label}</p>
          <div className="flex flex-wrap gap-1">
            {g.vars.map(v => (
              <button key={v} onClick={() => copy(v)} className={`text-xs px-2 py-0.5 rounded font-mono transition-colors ${copied === v ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' : 'bg-gray-100 dark:bg-gray-800 hover:bg-primary hover:text-white'}`}>
                {copied === v ? '✓' : v}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
