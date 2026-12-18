'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IoPeopleOutline, IoSyncOutline } from 'react-icons/io5';
import { getOnlineUsers } from '@/lib/isp-api';
import { getUsers } from '@/lib/users-api';
import { initials } from '@/lib/dashboard-utils';

type ProviderUser = {
  id: number | string;
  name: string;
};

export default function OnlineUsersPopover() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<Array<ProviderUser & { online: boolean }>>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, onlineRes] = await Promise.all([
        getUsers(),
        getOnlineUsers(),
      ]);

      const allUsers: ProviderUser[] = Array.isArray(usersRes.data) ? usersRes.data : [];
      const onlineIds = new Set(
        (Array.isArray(onlineRes.data) ? onlineRes.data : []).map((id) => Number(id)),
      );

      const merged = allUsers
        .filter((user) => onlineIds.has(Number(user.id)))
        .map((user) => ({
          id: user.id,
          name: user.name,
          online: true,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

      setUsers(merged);
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    load();
    const timer = window.setInterval(load, 20000);
    return () => window.clearInterval(timer);
  }, [open, load]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const onlineCount = users.filter((u) => u.online).length;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-colors hover:bg-black/[0.05] hover:text-gray-900 dark:text-white/70 dark:hover:bg-white/[0.08] dark:hover:text-white"
        aria-label="Usuários online e offline"
        title="Usuários do sistema"
        aria-expanded={open}
      >
        <IoPeopleOutline size={18} />
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-72 overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-xl dark:border-white/10 dark:bg-[#15171C]">
          <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3 text-xs font-semibold text-gray-900 dark:border-white/10 dark:text-white">
            <span>Usuários do sistema</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
              {onlineCount} online
            </span>
          </div>

          <div className="custom-scrollbar max-h-80 overflow-y-auto">
            {loading ? (
              <div className="flex justify-center py-8">
                <IoSyncOutline size={20} className="animate-spin text-gray-400" />
              </div>
            ) : users.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-gray-400 dark:text-white/40">
                Nenhum usuário online
              </p>
            ) : (
              users.map((user) => (
                <div
                  key={user.id}
                  className="flex items-center gap-3 border-b border-black/[0.05] px-4 py-2.5 last:border-b-0 dark:border-white/[0.06]"
                >
                  <div className="relative flex-shrink-0">
                    <div className="provix-avatar-sm !h-7 !w-7 !text-[10px]">
                      {initials(user.name)}
                    </div>
                    <span
                      className={`absolute bottom-0 right-0 h-2 w-2 rounded-full ring-2 ring-white dark:ring-[#15171C] ${
                        user.online ? 'bg-emerald-500' : 'bg-gray-400'
                      }`}
                    />
                  </div>
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-gray-800 dark:text-white/85">
                    {user.name}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
