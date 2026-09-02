'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { getUser, getToken, removeToken, setToken, setUser as persistUser } from '@/lib/auth';
import { resolveUserPermissions, type UserPermissions } from '@/lib/permissions';
import { AuthUser } from '@/types';
import api, { resolveApiBaseUrl } from '@/lib/api';
import {
  isNocProviderSupportSession,
  restoreSuperAdminSessionFromNocProviderAccess,
} from '@/lib/noc-provider-support';

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      const token = getToken();
      const u = getUser() as AuthUser | null;
      if (!token || !u) {
        setLoading(false);
        return;
      }

      setToken(token);

      const jwtPermissions = resolveUserPermissions(u, token);
      if (!cancelled) {
        setUser(jwtPermissions ? { ...u, permissions: jwtPermissions } : u);
      }

      if (u.role !== 'super_admin') {
        try {
          const { data } = await api.get<{
            role?: AuthUser['role'];
            permissions?: UserPermissions | null;
          }>('/auth/me');
          if (!cancelled && data?.permissions) {
            const next = {
              ...u,
              role: data.role || u.role,
              permissions: data.permissions,
            };
            persistUser(next);
            setUser(next);
          }
        } catch {
          // mantem permissao do JWT se /auth/me falhar
        }
      }

      if (!cancelled) setLoading(false);
    };

    boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const permissions = useMemo(
    (): UserPermissions | undefined =>
      resolveUserPermissions(user, getToken()),
    [user],
  );

  const logout = async () => {
    if (isNocProviderSupportSession()) {
      if (restoreSuperAdminSessionFromNocProviderAccess()) {
        router.push('/suporte');
        window.location.reload();
        return;
      }
    }

    const token = getToken();
    const u = getUser() as AuthUser | null;

    if (token) {
      const logoutPath =
        u?.role === 'super_admin' ? '/auth/super-admin/logout' : '/auth/provider/logout';
      try {
        await fetch(`${resolveApiBaseUrl()}${logoutPath}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
      } catch {
        // logout local segue mesmo se a API falhar
      }
    }

    removeToken();
    router.push('/login');
  };

  const isSuperAdmin = user?.role === 'super_admin';
  const isProvider = user?.role !== 'super_admin' && !!user;

  return { user, permissions, loading, logout, isSuperAdmin, isProvider };
}
