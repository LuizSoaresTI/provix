'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Loader2, Mail, Lock } from 'lucide-react';
import api from '@/lib/api';
import { getToken, getUser, setToken, setUser } from '@/lib/auth';
import { parseJwtPayload, type UserPermissions } from '@/lib/permissions';
import { firstAllowedPath } from '@/lib/module-access';
import { AuthResponse } from '@/types';
import { NocBrandLogo } from '@/components/layout/NocBrandLogo';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/dashboard';
  const redirectIsStockScan = redirectTo.startsWith('/e/');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginType, setLoginType] = useState<'super_admin' | 'provider'>(
    redirectIsStockScan ? 'provider' : 'super_admin',
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const version = process.env.NEXT_PUBLIC_APP_VERSION || '1.0.0-beta';
  const year = new Date().getFullYear();

  useEffect(() => {
    const token = getToken();
    const stored = getUser() as { role?: string; permissions?: UserPermissions } | null;
    if (!token || !stored) return;
    setToken(token);
    const jwtPayload = parseJwtPayload(token);
    const perms = (jwtPayload?.permissions ?? stored.permissions) as
      | UserPermissions
      | undefined;
    let dest = redirectTo.startsWith('/') ? redirectTo : '/dashboard';
    if (dest === '/login') dest = '/dashboard';
    if (stored.role !== 'super_admin' && !redirectIsStockScan && dest === '/dashboard') {
      dest = firstAllowedPath(perms);
    }
    router.replace(dest);
  }, [redirectTo, redirectIsStockScan, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const endpoint = loginType === 'super_admin'
        ? '/auth/super-admin/login'
        : '/auth/provider/login';

      const { data } = await api.post<AuthResponse>(endpoint, { email, password });
      setToken(data.access_token);
      const jwtPayload = parseJwtPayload(data.access_token);
      setUser({
        ...data.user,
        ...(jwtPayload?.permissions
          ? { permissions: jwtPayload.permissions as UserPermissions }
          : {}),
      });
      const perms = (jwtPayload?.permissions ??
        (data.user as { permissions?: UserPermissions }).permissions) as
        | UserPermissions
        | undefined;
      let dest = redirectTo.startsWith('/') ? redirectTo : '/dashboard';
      if (data.user.role !== 'super_admin' && !redirectIsStockScan && dest === '/dashboard') {
        dest = firstAllowedPath(perms);
      }
      router.push(dest);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Credenciais invalidas');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      {/* Lado esquerdo — desktop */}
      <div className="hidden lg:flex lg:w-2/5 flex-col items-center justify-center bg-[#0a0a0a] p-12 relative overflow-hidden">
        <div className="absolute inset-0 opacity-5">
          <div className="absolute top-20 left-10 w-32 h-32 rounded-full border border-gray-600"></div>
          <div className="absolute bottom-32 right-16 w-48 h-48 rounded-full border border-gray-700"></div>
          <div className="absolute top-1/2 left-1/3 w-24 h-24 rounded-full border border-gray-600"></div>
        </div>
        <span className="text-4xl font-bold text-[#DC2626] relative z-10">Provix</span>
        <p className="text-gray-400 text-center mt-4 text-sm leading-relaxed relative z-10">
          Gestão inteligente para<br />provedores de internet
        </p>
      </div>

      {/* Lado direito — formulário */}
      <div className="flex min-h-screen flex-1 flex-col bg-white p-8 dark:bg-[#111111]">
        <div className="flex w-full flex-1 items-center justify-center">
        <div className="w-full max-w-sm">
          {/* Logo mobile */}
          <div className="lg:hidden text-center mb-8">
            <span className="text-3xl font-bold text-[#DC2626]">Provix</span>
            <p className="text-gray-500 text-sm mt-1">Gestão inteligente para provedores</p>
          </div>

          {/* Seletor de tipo */}
          <div className="flex mb-6 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
            <button
              type="button"
              onClick={() => setLoginType('super_admin')}
              className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
                loginType === 'super_admin'
                  ? 'bg-[#DC2626] text-white'
                  : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}
            >
              Super Admin
            </button>
            <button
              type="button"
              onClick={() => setLoginType('provider')}
              className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
                loginType === 'provider'
                  ? 'bg-[#DC2626] text-white'
                  : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}
            >
              Provedor
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {loginType === 'provider' ? 'Email ou login' : 'Email'}
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type={loginType === 'provider' ? 'text' : 'email'}
                  name="username"
                  autoComplete={loginType === 'provider' ? 'username' : 'email'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full pl-10 pr-3 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#DC2626] focus:border-transparent"
                  placeholder={loginType === 'provider' ? 'admin.bflink ou admin@bflink.local' : 'seu@email.com'}
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Senha</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#DC2626] focus:border-transparent"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && (
              <p className="text-sm text-[#DC2626] bg-red-50 dark:bg-red-950/30 px-3 py-2 rounded-lg">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="animate-spin h-4 w-4" /> : 'Entrar'}
            </button>
          </form>
        </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingTop: '32px',
            marginTop: 'auto',
          }}
        >
          <NocBrandLogo showVersion version={version} year={year} />
        </div>
      </div>
    </div>
  );
}

export default function LoginForm() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#111111]">
          <Loader2 className="animate-spin text-gray-400" size={28} />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
