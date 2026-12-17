'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { IoNotificationsOutline } from 'react-icons/io5';
import {
  getSignatureNotifications,
  markSignatureNotificationRead,
  type SignatureNotification,
} from '@/lib/contract-signature-api';

export default function SignatureAlertsButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<SignatureNotification[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    getSignatureNotifications()
      .then((response) => {
        setUnread(Number(response.data.unread || 0));
        setItems(Array.isArray(response.data.items) ? response.data.items : []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const openItem = async (item: SignatureNotification) => {
    if (!item.read) {
      try {
        const response = await markSignatureNotificationRead(item.id);
        setUnread(Number(response.data.unread || 0));
        setItems(Array.isArray(response.data.items) ? response.data.items : []);
      } catch {
        load();
      }
    }
    setOpen(false);
    if (item.clientId) {
      router.push(`/clientes/${item.clientId}/contratos/${item.contractId}`);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((current) => !current);
          load();
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-colors hover:bg-black/[0.05] hover:text-gray-900 dark:text-white/70 dark:hover:bg-white/[0.08] dark:hover:text-white"
        aria-label="Avisos de assinatura"
        title="Avisos de assinatura"
      >
        <IoNotificationsOutline size={18} />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 flex h-2 w-2 rounded-full bg-primary ring-2 ring-[#F5F6F8] dark:ring-[#0D0E12]" />
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-50 w-80 overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-2 shadow-xl dark:border-white/10 dark:bg-[#15171C]">
          <div className="flex items-center justify-between px-2.5 py-1.5">
            <p className="text-xs font-semibold text-gray-700 dark:text-white/80">Assinaturas</p>
            {unread > 0 && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary-ink">
                {unread} nova{unread > 1 ? 's' : ''}
              </span>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-2.5 py-4 text-center text-xs text-gray-400 dark:text-white/40">
              Nenhum aviso recente
            </p>
          ) : (
            <ul className="custom-scrollbar max-h-80 overflow-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className={`w-full rounded-xl px-2.5 py-2 text-left text-xs transition-colors hover:bg-[#F5F6F8] dark:hover:bg-white/[0.06] ${
                      item.read ? 'text-gray-500 dark:text-white/45' : 'font-medium text-gray-900 dark:text-white'
                    }`}
                  >
                    {item.message}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
