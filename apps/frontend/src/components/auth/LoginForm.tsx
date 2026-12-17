'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Eye, EyeOff, Loader2, Mail, Lock, Shield } from 'lucide-react';
import api from '@/lib/api';
import { getToken, getUser, setToken, setUser } from '@/lib/auth';
import { parseJwtPayload, type UserPermissions } from '@/lib/permissions';
import { firstAllowedPath } from '@/lib/module-access';
import { AuthResponse } from '@/types';
import { totpErrorMessage, verifySuperAdmin2fa } from '@/lib/super-admin-2fa-api';
import { verifyProvider2fa } from '@/lib/isp-2fa-api';
import { BrandLogo } from '@/components/layout/BrandLogo';
import { LoginShowcase } from './LoginShowcase';
import { version as packageVersion } from '../../../package.json';

const rememberedLoginKey = 'provix_remembered_login';
const fieldClass = 'h-11 w-full rounded-xl border border-transparent bg-white text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';
const iconClass = 'pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/dashboard';
  const redirectIsStockScan = redirectTo.startsWith('/e/');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginType, setLoginType] = useState<'super_admin' | 'provider'>(
    'provider',
  );
  const [remember, setRemember] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [totpStep, setTotpStep] = useState(false);
  const [preAuthToken, setPreAuthToken] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const version = process.env.NEXT_PUBLIC_APP_VERSION || packageVersion;
  const year = new Date().getFullYear();

  useEffect(() => {
    const saved = localStorage.getItem(rememberedLoginKey);
    if (saved) {
      try {
        const account = JSON.parse(saved);
        if (
          typeof account?.email === 'string' &&
          (account.type === 'provider' || (account.type === 'super_admin' && !redirectIsStockScan))
        ) {
          setEmail(account.email);
          setLoginType(account.type);
        }
      } catch {
        localStorage.removeItem(rememberedLoginKey);
      }
    }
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

  const enterSession = (data: AuthResponse) => {
    if (!data.access_token || !data.user) {
      setError('Resposta de login incompleta');
      return;
    }
    if (remember) {
      localStorage.setItem(rememberedLoginKey, JSON.stringify({ email, type: loginType }));
    }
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
  };

  const resetTotpStep = () => {
    setTotpStep(false);
    setPreAuthToken('');
    setTotpCode('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (totpStep) {
        const { data } =
          loginType === 'super_admin'
            ? await verifySuperAdmin2fa(preAuthToken, totpCode.trim())
            : await verifyProvider2fa(preAuthToken, totpCode.trim());
        enterSession(data);
        return;
      }

      const endpoint = loginType === 'super_admin'
        ? '/auth/super-admin/login'
        : '/auth/provider/login';

      const { data } = await api.post<AuthResponse>(endpoint, { email, password });
      if (data.requires_2fa && data.pre_auth_token) {
        setPreAuthToken(data.pre_auth_token);
        setTotpCode('');
        setTotpStep(true);
        return;
      }
      enterSession(data);
    } catch (err: unknown) {
      setError(totpErrorMessage(err, 'Credenciais inválidas'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="grid min-h-screen [color-scheme:light] items-center gap-8 bg-[#f3f3f3] px-5 py-8 text-[#111] lg:grid-cols-[47%_53%] lg:gap-0 lg:px-[5vw] lg:py-[6vh]">
      <section className="mx-auto w-full max-w-[352px] lg:-translate-x-[1vw]">
        <header className="mb-6 pl-1">
          <BrandLogo className="mb-8 h-auto w-40" />
          <h1 className="text-3xl font-bold tracking-tight">{totpStep ? 'Segundo fator' : 'Acesse sua conta'}</h1>
          {totpStep && (
            <p className="mt-2 text-sm text-gray-600">
              Informe o código de 6 dígitos do autenticador ou um código de backup.
            </p>
          )}
        </header>
        <div role="group" aria-label="Tipo de acesso" className="mb-5 flex rounded-full bg-[#e6e6e7] p-1">
          {(['super_admin', 'provider'] as const).map((type) => (
            <button
              key={type}
              type="button"
              disabled={loading}
              aria-pressed={loginType === type}
              onClick={() => {
                resetTotpStep();
                setError('');
                setShowHelp(false);
                setLoginType(type);
              }}
              className={`flex-1 rounded-full py-1 text-sm transition-colors ${
                loginType === type
                  ? 'bg-[#14161a] font-medium text-white shadow-md'
                  : 'text-gray-600 hover:text-black'
              }`}
            >
              {type === 'provider' ? 'Provedor' : 'Super Admin'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 text-sm">
          {totpStep ? (
            <div>
              <label htmlFor="totp" className="mb-2 block pl-1 text-xs font-semibold">Código 2FA</label>
              <input
                id="totp"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                autoComplete="one-time-code"
                minLength={6}
                maxLength={16}
                required
                className={`${fieldClass} px-3 font-mono tracking-widest`}
                placeholder="000000 ou código de backup"
              />
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="username" className="mb-2 block pl-1 text-xs font-semibold">
                  {loginType === 'provider' ? 'Email ou login' : 'Email'}
                </label>
                <div className="relative">
                  <Mail size={17} className={iconClass} />
                  <input
                    id="username"
                    type={loginType === 'provider' ? 'text' : 'email'}
                    name="username"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className={`${fieldClass} pl-9 pr-3`}
                    placeholder={loginType === 'provider' ? 'Seu email ou login' : 'seu@email.com'}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="password" className="mb-2 block pl-1 text-xs font-semibold">Senha</label>
                <div className="relative">
                  <Lock size={17} className={iconClass} />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    className={`${fieldClass} pl-9 pr-10`}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 grid w-10 place-items-center text-gray-500 hover:text-gray-900"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[13px]" title="Lembrar apenas o email ou login e o perfil neste navegador">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => {
                    setRemember(e.target.checked);
                    if (!e.target.checked) localStorage.removeItem(rememberedLoginKey);
                  }}
                  className="h-4 w-4 accent-[#14161a]"
                />
                Lembrar meu acesso
              </label>
            </>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="flex h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#14161a] text-base font-medium text-white transition-colors hover:bg-gray-800 disabled:opacity-50"
          >
            {loading ? <Loader2 aria-label="Entrando" className="h-4 w-4 animate-spin" /> : totpStep ? (
              <><Shield size={16} /> Verificar e entrar</>
            ) : (
              <>Entrar <ArrowRight size={16} /></>
            )}
          </button>
          {!totpStep && (
            <div className="space-y-2">
              <button
                type="button"
                aria-expanded={showHelp}
                onClick={() => setShowHelp(!showHelp)}
                className="pl-1 text-[13px] hover:underline"
              >
                Esqueci minha senha
              </button>
              {showHelp && (
                <p className="rounded-lg bg-white p-3">
                  Solicite a redefinição da senha ao {loginType === 'provider' ? 'administrador do seu provedor' : 'suporte do Provix'}.
                </p>
              )}
            </div>
          )}
          {totpStep && (
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                resetTotpStep();
                setError('');
              }}
              className="w-full text-center hover:underline"
            >
              Voltar ao email e senha
            </button>
          )}
        </form>

        <footer className="mt-6 pl-1 text-[11px] text-gray-500">
          <span className="whitespace-nowrap">Provix v{version} - {year}</span>
        </footer>
      </section>
      <LoginShowcase />
    </main>
  );
}

export default function LoginForm() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f3f3f3] [color-scheme:light]">
          <Loader2 className="animate-spin text-gray-400" size={28} />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
