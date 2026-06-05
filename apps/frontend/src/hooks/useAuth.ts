'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getUser, getToken, removeToken } from '@/lib/auth';
import { AuthUser } from '@/types';

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const token = getToken();
    const u = getUser();
    if (token && u) setUser(u);
    setLoading(false);
  }, []);

  const logout = () => {
    removeToken();
    router.push('/login');
  };

  const isSuperAdmin = user?.role === 'super_admin';
  const isProvider = user?.role !== 'super_admin' && !!user;

  return { user, loading, logout, isSuperAdmin, isProvider };
}
