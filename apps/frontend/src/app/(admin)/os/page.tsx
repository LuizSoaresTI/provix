'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, CircleDot, ClipboardList, Loader2, PlayCircle, User } from 'lucide-react';
import api from '@/lib/api';
import { clientFichaPath } from '@/lib/client-ficha-tabs';
import { useAuth } from '@/hooks/useAuth';

type OsStatus = 'open' | 'in_progress' | 'closed';

type BoardCounts = {
  open: number;
  in_progress: number;
  closed: number;
};

type OsClient = {
  occurrence_id: number;
  client_id: number;
  client_name: string;
  pop_id: number | null;
  pop_name: string | null;
  os_id: number | null;
  os_number: string | null;
  os_reason: string | null;
};

const CARDS: {
  status: OsStatus;
  label: string;
  barColor: string;
  iconBg: string;
  iconColor: string;
  icon: typeof CircleDot;
}[] = [
  {
    status: 'open',
    label: 'Abertas',
    barColor: '#F97316',
    iconBg: 'rgba(249, 115, 22, 0.12)',
    iconColor: '#F97316',
    icon: CircleDot,
  },
  {
    status: 'in_progress',
    label: 'Em execucao',
    barColor: '#2563EB',
    iconBg: 'rgba(37, 99, 235, 0.12)',
    iconColor: '#2563EB',
    icon: PlayCircle,
  },
  {
    status: 'closed',
    label: 'Encerradas',
    barColor: '#16A34A',
    iconBg: 'rgba(22, 163, 74, 0.12)',
    iconColor: '#16A34A',
    icon: CheckCircle2,
  },
];

const STATUS_TITLE: Record<OsStatus, string> = {
  open: 'OS abertas por POP',
  in_progress: 'OS em execucao por POP',
  closed: 'OS encerradas por POP',
};

function groupByPop(items: OsClient[]) {
  const groups: { key: string; name: string; items: OsClient[] }[] = [];
  const index = new Map<string, number>();
  for (const item of items) {
    const key = item.pop_id == null ? 'none' : String(item.pop_id);
    const existing = index.get(key);
    if (existing == null) {
      index.set(key, groups.length);
      groups.push({ key, name: item.pop_name || 'Sem POP', items: [item] });
    } else {
      groups[existing].items.push(item);
    }
  }
  return groups;
}

export default function OsBoardPage() {
  const router = useRouter();
  const { user } = useAuth();
  const isTechnician = user?.role === 'technician';
  const [counts, setCounts] = useState<BoardCounts | null>(null);
  const [selected, setSelected] = useState<OsStatus>('open');
  const [clients, setClients] = useState<OsClient[]>([]);
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [loadingList, setLoadingList] = useState(true);

  const loadCounts = useCallback(async () => {
    setLoadingCounts(true);
    try {
      const { data } = await api.get<BoardCounts>('/isp/os/board');
      setCounts(data);
    } catch {
      setCounts({ open: 0, in_progress: 0, closed: 0 });
    } finally {
      setLoadingCounts(false);
    }
  }, []);

  const loadClients = useCallback(async (status: OsStatus) => {
    setLoadingList(true);
    try {
      const { data } = await api.get<OsClient[]>('/isp/os/board/clients', {
        params: { status },
      });
      setClients(Array.isArray(data) ? data : []);
    } catch {
      setClients([]);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  useEffect(() => {
    loadClients(selected);
  }, [selected, loadClients]);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>
          Ordens de Servico
        </h1>
        <p className="mt-1 text-sm provix-label">
          {isTechnician
            ? 'Somente as ordens de servico atribuidas a voce, agrupadas pelo POP do contrato.'
            : 'As ordens de servico ficam agrupadas pelo POP do contrato.'}
        </p>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {CARDS.map((card) => {
          const Icon = card.icon;
          const value = counts ? counts[card.status] : '—';
          const active = selected === card.status;
          return (
            <button
              key={card.status}
              type="button"
              onClick={() => setSelected(card.status)}
              className="provix-metric-card w-full text-left"
              style={
                active
                  ? { borderColor: card.barColor, boxShadow: `0 0 0 1px ${card.barColor}` }
                  : undefined
              }
            >
              <div className="provix-metric-bar" style={{ background: card.barColor }} />
              <div className="mb-3.5 flex items-start justify-between">
                <span className="provix-metric-label">{card.label}</span>
                <div className="rounded-lg p-[7px]" style={{ background: card.iconBg }}>
                  <Icon size={16} style={{ color: card.iconColor }} />
                </div>
              </div>
              <div className="provix-metric-value">
                {loadingCounts ? '—' : value}
              </div>
              <div className="provix-metric-sub">
                {active ? 'exibindo por POP abaixo' : 'clique para ver por POP'}
              </div>
            </button>
          );
        })}
      </div>

      <div className="provix-panel">
        <h2 className="provix-panel-title mb-4">
          <ClipboardList size={16} />
          {STATUS_TITLE[selected]}
        </h2>
        {loadingList ? (
          <div className="flex justify-center py-10">
            <Loader2 className="animate-spin text-primary" />
          </div>
        ) : clients.length === 0 ? (
          <p className="py-8 text-center text-sm provix-label">
            Nenhuma OS neste status.
          </p>
        ) : (
          <div className="space-y-6">
            {groupByPop(clients).map((group) => (
              <section key={group.key}>
                <h3
                  className="mb-1 px-1 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--muted-foreground)' }}
                >
                  {group.name}
                  <span className="ml-2 font-normal">{group.items.length}</span>
                </h3>
                <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {group.items.map((item) => (
                    <li key={`${group.key}-${item.occurrence_id}-${item.os_id ?? 0}`}>
                      <button
                        type="button"
                        onClick={() =>
                          router.push(clientFichaPath(item.client_id, 'ocorrencias'))
                        }
                        className="flex w-full items-center gap-3 px-1 py-3 text-left hover:opacity-80"
                        style={{ color: 'var(--foreground)' }}
                      >
                        <span
                          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs"
                          style={{ background: 'var(--muted)', color: 'var(--muted-foreground)' }}
                        >
                          <User size={14} />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-medium">{item.client_name}</span>
                          {item.os_number && (
                            <span className="block truncate text-xs provix-label">
                              OS #{item.os_number}
                              {item.os_reason ? ` · ${item.os_reason}` : ''}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
