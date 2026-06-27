'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, ExternalLink, Loader2 } from 'lucide-react';
import {
  downloadDiciCsvFromResponse,
  gerarArquivoDici,
  type DiciGerarResponse,
} from '@/lib/anatel-api';

const MONTHS = [
  { value: 1, label: 'Janeiro' },
  { value: 2, label: 'Fevereiro' },
  { value: 3, label: 'Marco' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Maio' },
  { value: 6, label: 'Junho' },
  { value: 7, label: 'Julho' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Setembro' },
  { value: 10, label: 'Outubro' },
  { value: 11, label: 'Novembro' },
  { value: 12, label: 'Dezembro' },
];

const MISSING_FIELD_LABELS: Record<string, string> = {
  address_zone: 'Zona urbana/rural',
  address_ibge_code: 'Codigo IBGE',
  person_type: 'Tipo de pessoa',
  access_medium: 'Meio de transmissao',
  access_technology: 'Tecnologia de acesso',
};

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="provix-card">
      <p className="mb-1 text-xs provix-label">{label}</p>
      <p className="text-2xl font-bold text-[#DC2626]">{value}</p>
    </div>
  );
}

export default function DiciGerarPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<DiciGerarResponse | null>(null);

  const yearOptions = useMemo(() => {
    const current = now.getFullYear();
    return [current - 1, current, current + 1];
  }, [now]);

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const response = await gerarArquivoDici(year, month);
      setResult(response.data);
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string | string[] } } };
      const message = err.response?.data?.message;
      setError(Array.isArray(message) ? message.join(', ') : message || 'Erro ao gerar arquivo DICI.');
    } finally {
      setLoading(false);
    }
  };

  const selectClass =
    'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800';

  return (
    <div>
      <h1 className="mb-2 text-2xl font-bold">Gerar arquivo DICI — Anatel</h1>
      <p className="mb-6 text-sm provix-label">
        Gera o CSV SCM Acessos Mensal para upload manual no portal Coleta de Dados Anatel.
        Contratos considerados: status <strong>ativo</strong> ou <strong>suspenso</strong>.
      </p>

      <div className="provix-card mb-6 max-w-3xl">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">Ano de referencia</label>
            <select value={year} onChange={(e) => setYear(+e.target.value)} className={selectClass}>
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Mes de referencia</label>
            <select value={month} onChange={(e) => setMonth(+e.target.value)} className={selectClass}>
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="btn-primary inline-flex items-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : null}
            Gerar arquivo DICI
          </button>
          <Link href="/anatel/dici/pendencias" className="btn-neutral inline-flex items-center gap-2 text-sm">
            Ver pendencias
            <ExternalLink size={14} />
          </Link>
        </div>

        {error && <p className="mt-4 text-sm text-red-500">{error}</p>}
      </div>

      {result && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SummaryCard label="Contratos incluidos" value={result.included_contracts} />
            <SummaryCard label="Contratos excluidos" value={result.excluded_contracts} />
            <SummaryCard label="Linhas no CSV (agrupadas)" value={result.grouped_rows} />
          </div>

          <div className="provix-card">
            <p className="mb-3 text-sm provix-label">
              Arquivo: <strong>{result.filename}</strong> — encoding {result.csv_encoding}, delimitador
              &quot;{result.csv_delimiter}&quot;, fim de linha {result.csv_line_ending}.
            </p>
            <button
              type="button"
              onClick={() => downloadDiciCsvFromResponse(result)}
              className="btn-primary inline-flex items-center gap-2"
            >
              <Download size={16} />
              Baixar CSV
            </button>
            <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">
              Revise uma amostra do arquivo antes do primeiro envio real no portal da Anatel.
            </p>
          </div>

          {result.excluded.length > 0 && (
            <section className="provix-card">
              <h2 className="mb-1 text-lg font-semibold text-[#F97316]">Registros excluidos por pendencia</h2>
              <p className="mb-4 text-xs provix-label">
                Contratos com campos obrigatorios ausentes nao entram no arquivo. Corrija em{' '}
                <Link href="/anatel/dici/pendencias" className="text-[#DC2626] hover:underline">
                  Pendencias DICI
                </Link>
                .
              </p>
              <div className="overflow-x-auto">
                <table className="provix-table w-full text-sm">
                  <thead>
                    <tr>
                      <th className="text-left">Contrato</th>
                      <th className="text-left">Cliente</th>
                      <th className="text-left">Pendencias</th>
                      <th className="text-left">Acao</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.excluded.map((row) => (
                      <tr key={row.contract_id}>
                        <td>
                          <div className="font-medium">#{row.contract_id}</div>
                          <div className="text-xs provix-label">{row.pppoe_username || row.plan_name || '—'}</div>
                        </td>
                        <td>{row.client_name}</td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {row.missing_fields.map((field) => (
                              <span
                                key={field}
                                className="inline-flex rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400"
                              >
                                {MISSING_FIELD_LABELS[field] || field}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td>
                          <Link
                            href={`/clientes/${row.client_id}/contratos/${row.contract_id}`}
                            className="inline-flex items-center gap-1 text-[#DC2626] hover:underline"
                          >
                            Abrir contrato
                            <ExternalLink size={14} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
