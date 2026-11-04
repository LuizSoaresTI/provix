'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { checkPppoeUsername } from '@/lib/isp-api';
import { normalizePppoeCredential } from '@/lib/normalize-pppoe';

export type PppoeLoginConflict = {
  username: string;
  contract_id: number;
  client_id?: number;
  client_name?: string;
  contract_status?: string;
};

export function pppoeConflictMessage(conflict: PppoeLoginConflict) {
  const who = conflict.client_name ? ` (${conflict.client_name})` : '';
  return `O login ${conflict.username} ja existe no contrato #${conflict.contract_id}${who}.`;
}

export function usePppoeLoginCheck(username: string, excludeContractId?: string | number) {
  const [conflict, setConflict] = useState<PppoeLoginConflict | null>(null);

  useEffect(() => {
    const login = normalizePppoeCredential(username || '').trim();
    if (!login) {
      setConflict(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { data } = await checkPppoeUsername(login, excludeContractId);
        if (cancelled) return;
        setConflict(data?.exists ? data : null);
      } catch {
        if (!cancelled) setConflict(null);
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, excludeContractId]);

  return conflict;
}

export default function PppoeLoginConflictAlert({ conflict }: { conflict: PppoeLoginConflict | null }) {
  if (!conflict) return null;

  return (
    <div className="mt-1.5 flex gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/30">
      <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-[#DC2626]" />
      <div>
        <p className="m-0 text-sm font-medium text-[#DC2626]">Login PPPoE ja existe</p>
        <p className="m-0 mt-1 text-xs text-gray-600 dark:text-gray-400">
          O login <strong className="font-mono">{conflict.username}</strong> ja esta no contrato{' '}
          <strong>#{conflict.contract_id}</strong>
          {conflict.client_name ? <> ({conflict.client_name})</> : null}.
        </p>
        {conflict.client_id ? (
          <Link
            href={`/clientes/${conflict.client_id}/contratos/${conflict.contract_id}`}
            className="mt-1 inline-block text-xs text-[#F97316] hover:underline"
          >
            Ver contrato
          </Link>
        ) : null}
      </div>
    </div>
  );
}
