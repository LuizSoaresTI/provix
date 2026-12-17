'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  IoAddOutline,
  IoCalendarOutline,
  IoCompassOutline,
  IoDocumentTextOutline,
  IoHelpCircleOutline,
  IoLogOutOutline,
  IoMenuOutline,
  IoMoonOutline,
  IoSettingsOutline,
  IoSunnyOutline,
  IoTerminalOutline,
} from 'react-icons/io5';
import { useAuth } from '@/hooks/useAuth';
import { canAccessModule } from '@/lib/permissions';
import { requestProductTour } from '@/lib/product-tour';
import { formatDashboardDate, initials } from '@/lib/dashboard-utils';
import { GlobalSearch } from './GlobalSearch';
import SignatureAlertsButton from './SignatureAlertsButton';
import OnlineUsersPopover from './OnlineUsersPopover';
import { ChangelogDialog } from './ChangelogModal';
import AccessConsoleDock, { type AccessConsoleMode } from './AccessConsoleDock';

interface TopBarProps {
  onMenuClick?: () => void;
}

function getSectionTitle(pathname: string): string | null {
  if (pathname === '/dashboard' || pathname === '/') return null;
  if (pathname === '/clientes/novo') return 'Novo Cliente';
  if (/^\/clientes\/[^/]+\/editar$/.test(pathname)) return 'Editar Cliente';
  if (pathname.startsWith('/clientes')) return 'Clientes';
  if (pathname.startsWith('/pre-cadastro')) return 'Pré-cadastro';
  if (pathname.startsWith('/consulta')) return 'Consulta';
  if (pathname === '/contratos/novo') return 'Novo Contrato';
  if (pathname.startsWith('/contratos')) return 'Contratos';
  if (pathname.startsWith('/os')) return 'Ordens de Serviço';
  if (pathname.startsWith('/financeiro')) return 'Financeiro';
  if (pathname.startsWith('/relatorios')) return 'Relatórios';
  if (pathname.startsWith('/anatel')) return 'Anatel DICI';
  if (pathname.startsWith('/estoque')) return 'Estoque';
  if (pathname.startsWith('/rede/monitoramento')) return 'Monitoramento';
  if (pathname.startsWith('/rede')) return 'Rede';
  if (pathname.startsWith('/configuracoes')) return 'Configurações';
  if (pathname.startsWith('/minha-conta') || pathname.startsWith('/super-admin/minha-conta')) {
    return 'Minha Conta';
  }
  if (pathname.startsWith('/provedores')) return 'Provedores';
  if (pathname.startsWith('/suporte')) return 'Suporte ao Cliente';
  if (pathname.startsWith('/planos')) return 'Faixas de Preço';
  if (pathname.startsWith('/faturamento')) return 'Faturamento';
  if (pathname.startsWith('/super-admin')) return 'Super Admin';
  return 'Painel';
}

export default function TopBar({ onMenuClick }: TopBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, permissions, logout, isProvider, isSuperAdmin } = useAuth();
  const { theme, setTheme } = useTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [consoleMode, setConsoleMode] = useState<AccessConsoleMode>('closed');
  const settingsRef = useRef<HTMLDivElement>(null);
  const helpRef = useRef<HTMLDivElement>(null);

  const isAdmin = user?.role === 'admin';
  const canClients = isProvider && canAccessModule(permissions, 'clients');
  const canSettings = isProvider && canAccessModule(permissions, 'settings');
  const providerName = user?.provider?.name || user?.name || 'Provedor';
  const sectionTitle = getSectionTitle(pathname);
  const isDashboard = sectionTitle === null;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
      if (helpRef.current && !helpRef.current.contains(e.target as Node)) {
        setHelpOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const accountHref = isSuperAdmin ? '/super-admin/minha-conta' : '/minha-conta';

  return (
    <>
      <header className="provix-topbar">
        {/* Esquerda: menu mobile + boas-vindas / título + data */}
        <div className="flex min-w-0 items-center gap-3">
          {onMenuClick && (
            <button
              type="button"
              onClick={onMenuClick}
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-gray-700 transition-colors hover:bg-gray-50 lg:hidden dark:border-white/10 dark:bg-white/[0.06] dark:text-white"
              aria-label="Abrir menu"
            >
              <IoMenuOutline size={20} />
            </button>
          )}

          <div className="min-w-0">
            <h1 className="truncate text-[18px] font-bold tracking-tight text-gray-900 sm:text-[21px] dark:text-white">
              {isDashboard ? `Bem-vindo, ${providerName}` : sectionTitle}
            </h1>
            <div className="mt-1 hidden items-center gap-1.5 sm:inline-flex">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.06] bg-white px-2.5 py-0.5 text-[11px] font-medium text-gray-500 shadow-[0_1px_2px_rgba(15,23,42,0.02)] dark:border-white/10 dark:bg-white/[0.05] dark:text-white/55">
                <IoCalendarOutline size={12} className="text-gray-400" />
                {formatDashboardDate()}
              </span>
            </div>
          </div>
        </div>

        {/* Centro: Command Palette (Ctrl + K) */}
        {(canClients || isSuperAdmin) && (
          <div className="hidden min-w-0 flex-1 justify-center px-2 md:flex">
            <GlobalSearch />
          </div>
        )}

        {/* Direita: CTAs + Perfil + Ações rápidas */}
        <div className="flex flex-shrink-0 items-center gap-2 sm:gap-2.5">
          {canClients && (
            <div className="hidden items-center gap-2 xl:flex">
              <button
                type="button"
                onClick={() => router.push('/clientes/novo')}
                className="btn-primary !px-3.5 !py-2 !text-xs font-semibold shadow-sm"
              >
                <IoAddOutline size={15} />
                Novo Cliente
              </button>
              <button
                type="button"
                onClick={() => router.push('/contratos/novo')}
                className="btn-neutral !px-3.5 !py-2 !text-xs font-semibold"
              >
                <IoAddOutline size={15} />
                Novo Contrato
              </button>
            </div>
          )}

          {/* Bloco de perfil */}
          <Link
            href={accountHref}
            data-tour={!isSuperAdmin ? 'minha-conta' : undefined}
            className="hidden items-center gap-2.5 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-black/[0.04] sm:flex dark:hover:bg-white/[0.06]"
          >
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#111215] text-xs font-semibold text-white dark:bg-primary">
              {initials(user?.name || 'US')}
            </div>
            <div className="hidden min-w-0 leading-tight lg:block">
              <div className="max-w-[150px] truncate text-[11px] font-bold uppercase tracking-wide text-gray-900 dark:text-white">
                {user?.name || 'Usuário'}
              </div>
              <div className="text-[11px] font-medium text-gray-500 dark:text-white/50">
                Minha Conta
              </div>
            </div>
          </Link>

          {/* Ícones de utilidade */}
          <div className="flex items-center gap-0.5">
            {isProvider && <SignatureAlertsButton />}

            {isAdmin && <OnlineUsersPopover />}

            {/* Configurações / Tema / Sair */}
            <div ref={settingsRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen((prev) => !prev);
                  setHelpOpen(false);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-colors hover:bg-black/[0.05] hover:text-gray-900 dark:text-white/70 dark:hover:bg-white/[0.08] dark:hover:text-white"
                aria-label="Preferências e configurações"
                title="Preferências"
              >
                <IoSettingsOutline size={18} />
              </button>

              {settingsOpen && (
                <div className="absolute right-0 top-11 z-50 w-56 overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-[#15171C]">
                  <button
                    type="button"
                    onClick={() => {
                      setTheme(theme === 'dark' ? 'light' : 'dark');
                      setSettingsOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                  >
                    {theme === 'dark' ? (
                      <IoSunnyOutline size={16} className="text-amber-500" />
                    ) : (
                      <IoMoonOutline size={16} className="text-gray-500" />
                    )}
                    <span>{theme === 'dark' ? 'Modo Claro' : 'Modo Escuro'}</span>
                  </button>

                  {isProvider && (
                    <button
                      type="button"
                      onClick={() => {
                        setConsoleMode((prev) => (prev === 'expanded' ? 'closed' : 'expanded'));
                        setSettingsOpen(false);
                      }}
                      className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <span className="flex items-center gap-2.5">
                        <IoTerminalOutline size={16} className="text-gray-500 dark:text-white/60" />
                        <span>Console de Acessos</span>
                      </span>
                      <span
                        className={`h-2 w-2 rounded-full ${
                          consoleMode !== 'closed'
                            ? 'bg-emerald-500'
                            : 'bg-gray-300 dark:bg-white/20'
                        }`}
                      />
                    </button>
                  )}

                  {canSettings && (
                    <Link
                      href="/configuracoes/empresa"
                      onClick={() => setSettingsOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <IoSettingsOutline size={16} className="text-gray-500" />
                      <span>Configurações do Provedor</span>
                    </Link>
                  )}

                  <div className="my-1 h-px bg-black/[0.06] dark:bg-white/10" />

                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      logout();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                  >
                    <IoLogOutOutline size={16} />
                    <span>Sair do sistema</span>
                  </button>
                </div>
              )}
            </div>

            {/* Ajuda / Tour / Changelog */}
            <div ref={helpRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setHelpOpen((prev) => !prev);
                  setSettingsOpen(false);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-colors hover:bg-black/[0.05] hover:text-gray-900 dark:text-white/70 dark:hover:bg-white/[0.08] dark:hover:text-white"
                aria-label="Ajuda e novidades"
                title="Ajuda"
              >
                <IoHelpCircleOutline size={19} />
              </button>

              {helpOpen && (
                <div className="absolute right-0 top-11 z-50 w-56 overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-[#15171C]">
                  {isProvider && (
                    <button
                      type="button"
                      onClick={() => {
                        setHelpOpen(false);
                        requestProductTour();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                    >
                      <IoCompassOutline size={16} className="text-primary-ink" />
                      <span>Tour guiado do sistema</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setHelpOpen(false);
                      setChangelogOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-700 transition-colors hover:bg-[#F5F6F8] dark:text-white/85 dark:hover:bg-white/[0.06]"
                  >
                    <IoDocumentTextOutline size={16} className="text-gray-500" />
                    <span>Changelog e Versões</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Busca mobile compacta */}
      {(canClients || isSuperAdmin) && (
        <div className="px-4 pb-2 md:hidden">
          <GlobalSearch />
        </div>
      )}

      <ChangelogDialog open={changelogOpen} onClose={() => setChangelogOpen(false)} />
      {isProvider && (
        <AccessConsoleDock mode={consoleMode} onChangeMode={setConsoleMode} />
      )}
    </>
  );
}
