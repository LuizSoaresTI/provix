'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell } from 'lucide-react';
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
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((current) => !current);
          load();
        }}
        className="btn-neutral relative flex h-8 w-8 items-center justify-center p-0"
        aria-label="Avisos de assinatura"
        title="Avisos de assinatura"
      >
        <Bell size={16} />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-medium text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-50 w-80 rounded-lg border border-gray-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-[#111111]">
          <p className="px-2 py-1 text-xs font-medium text-gray-500">Assinaturas</p>
          {items.length === 0 ? (
            <p className="px-2 py-3 text-sm text-gray-500">Nenhum aviso</p>
          ) : (
            <ul className="max-h-80 overflow-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className={`w-full rounded-md px-2 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800 ${item.read ? 'text-gray-500' : 'text-gray-900 dark:text-gray-100'}`}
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
