'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { getUser, getToken, removeToken } from '@/lib/auth';
import { resolveUserPermissions, type UserPermissions } from '@/lib/permissions';
import { AuthUser } from '@/types';
import {
  isNocProviderSupportSession,
  restoreSuperAdminSessionFromNocProviderAccess,
} from '@/lib/noc-provider-support';

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const token = getToken();
    const u = getUser() as AuthUser | null;
    if (token && u) {
      const permissions = resolveUserPermissions(u, token);
      setUser(permissions ? { ...u, permissions } : u);
    }
    setLoading(false);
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

    if (token && u?.role !== 'super_admin') {
      try {
        await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/provider/logout`, {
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
