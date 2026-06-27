'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Users, Loader2 } from 'lucide-react';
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
        .map((user) => ({
          id: user.id,
          name: user.name,
          online: onlineIds.has(Number(user.id)),
        }))
        .sort((a, b) => {
          if (a.online !== b.online) return a.online ? -1 : 1;
          return a.name.localeCompare(b.name, 'pt-BR');
        });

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
        className="btn-neutral flex h-8 w-8 items-center justify-center p-0"
        aria-label="Usuarios online e offline"
        aria-expanded={open}
      >
        <Users size={16} />
      </button>

      {open && (
        <div
          className="absolute right-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-xl border shadow-lg"
          style={{
            background: '#111111',
            borderColor: 'rgba(255, 255, 255, 0.12)',
          }}
        >
          <div
            className="border-b px-4 py-3 text-sm font-medium"
            style={{ borderColor: 'rgba(255, 255, 255, 0.08)', color: 'rgba(255,255,255,0.9)' }}
          >
            Usuarios do sistema
            <span className="ml-2 text-xs font-normal text-white/50">
              {onlineCount} online
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto">
            {loading ? (
              <div className="flex justify-center py-8">
                <Loader2 size={20} className="animate-spin text-white/40" />
              </div>
            ) : users.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-white/50">
                Nenhum usuario encontrado
              </p>
            ) : (
              users.map((user) => (
                <div
                  key={user.id}
                  className="flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0"
                  style={{ borderColor: 'rgba(255, 255, 255, 0.06)' }}
                >
                  <div className="relative flex-shrink-0">
                    <div className="provix-avatar h-7 w-7 text-xs">{initials(user.name)}</div>
                    <span
                      className={`absolute bottom-0 right-0 h-2 w-2 rounded-full ring-1 ring-black ${
                        user.online ? 'bg-green-500' : 'bg-gray-500'
                      }`}
                    />
                  </div>
                  <span className="min-w-0 flex-1 truncate text-sm text-white/80">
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
