'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ExternalLink, Loader2 } from 'lucide-react';
import { getDiciPendencias, type DiciPendenciasResponse } from '@/lib/anatel-api';

const CONTRACT_STATUS_LABELS: Record<string, string> = {
  active: 'Ativo',
  suspended: 'Suspenso',
};

const MISSING_FIELD_LABELS: Record<string, string> = {
  address_zone: 'Zona urbana/rural',
  address_ibge_code: 'Codigo IBGE',
  person_type: 'Tipo de pessoa',
  access_medium: 'Meio de transmissao',
  access_technology: 'Tecnologia de acesso',
};

function PendencyBadge({ field }: { field: string }) {
  return (
    <span className="inline-flex rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
      {MISSING_FIELD_LABELS[field] || field}
    </span>
  );
}

function SummaryCard({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div className="provix-card">
      <p className="text-xs provix-label mb-1">{label}</p>
      <p className={`text-2xl font-bold ${accent || 'text-[#DC2626]'}`}>{value}</p>
    </div>
  );
}

export default function DiciPendenciasPage() {
  const [data, setData] = useState<DiciPendenciasResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getDiciPendencias()
      .then((r) => setData(r.data))
      .catch(() => setError('Nao foi possivel carregar as pendencias DICI.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-[#DC2626]" size={28} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="provix-card text-sm text-red-500">
        {error || 'Erro ao carregar pendencias.'}
      </div>
    );
  }

  const { counts, clients, contracts } = data;
  const hasPendencies = counts.clients_total > 0 || counts.contracts_total > 0;

  return (
    <div>
      <h1 className="mb-2 text-2xl font-bold">Pendencias DICI — Anatel</h1>
      <p className="mb-6 text-sm provix-label">
        Clientes e contratos com classificacao incompleta para geracao do arquivo DICI Acessos Mensal.
        Contratos considerados: status <strong>ativo</strong> ou <strong>suspenso</strong> (inadimplencia).
      </p>

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <SummaryCard label="Clientes pendentes" value={counts.clients_total} />
        <SummaryCard label="Sem zona" value={counts.clients_missing_zone} />
        <SummaryCard label="Sem IBGE" value={counts.clients_missing_ibge} />
        {typeof counts.clients_missing_person_type === 'number' && (
          <SummaryCard label="Sem tipo pessoa" value={counts.clients_missing_person_type} />
        )}
        <SummaryCard label="Contratos pendentes" value={counts.contracts_total} />
        <SummaryCard label="Sem meio" value={counts.contracts_missing_medium} />
        <SummaryCard label="Sem tecnologia" value={counts.contracts_missing_technology} />
      </div>

      {!hasPendencies ? (
        <div className="provix-card flex items-center gap-3 text-sm text-emerald-600 dark:text-emerald-400">
          <AlertTriangle size={18} />
          Nenhuma pendencia encontrada. O cadastro esta pronto para a proxima etapa de geracao do arquivo.
        </div>
      ) : (
        <div className="space-y-8">
          <section className="provix-card">
            <h2 className="mb-1 text-lg font-semibold text-[#F97316]">Clientes pendentes</h2>
            <p className="mb-4 text-xs provix-label">
              Com contrato ativo ou suspenso e zona ou codigo IBGE nao informados.
            </p>
            {clients.length === 0 ? (
              <p className="text-sm provix-label">Nenhum cliente pendente.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="provix-table w-full text-sm">
                  <thead>
                    <tr>
                      <th className="text-left">Cliente</th>
                      <th className="text-left">Cidade/UF</th>
                      <th className="text-left">Pendencias</th>
                      <th className="text-left">Acao</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <div className="font-medium">{c.name}</div>
                          <div className="text-xs provix-label">{c.cpf_cnpj || '—'}</div>
                        </td>
                        <td>
                          {[c.address_city, c.address_state].filter(Boolean).join(' / ') || '—'}
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {c.missing_fields.map((f) => (
                              <PendencyBadge key={f} field={f} />
                            ))}
                          </div>
                        </td>
                        <td>
                          <Link
                            href={`/clientes/${c.id}/editar`}
                            className="inline-flex items-center gap-1 text-[#DC2626] hover:underline"
                          >
                            Editar cliente
                            <ExternalLink size={14} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="provix-card">
            <h2 className="mb-1 text-lg font-semibold text-[#F97316]">Contratos pendentes</h2>
            <p className="mb-4 text-xs provix-label">
              Ativos ou suspensos com meio de transmissao ou tecnologia de acesso nao informados.
            </p>
            {contracts.length === 0 ? (
              <p className="text-sm provix-label">Nenhum contrato pendente.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="provix-table w-full text-sm">
                  <thead>
                    <tr>
                      <th className="text-left">Contrato</th>
                      <th className="text-left">Cliente</th>
                      <th className="text-left">Status</th>
                      <th className="text-left">Pendencias</th>
                      <th className="text-left">Acao</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contracts.map((ct) => (
                      <tr key={ct.id}>
                        <td>
                          <div className="font-medium">#{ct.id}</div>
                          <div className="text-xs provix-label">{ct.pppoe_username || ct.plan_name || '—'}</div>
                        </td>
                        <td>{ct.client_name}</td>
                        <td>{CONTRACT_STATUS_LABELS[ct.status] || ct.status}</td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {ct.missing_fields.map((f) => (
                              <PendencyBadge key={f} field={f} />
                            ))}
                          </div>
                        </td>
                        <td>
                          <Link
                            href={`/clientes/${ct.client_id}/contratos/${ct.id}`}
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
            )}
          </section>
        </div>
      )}
    </div>
  );
}
