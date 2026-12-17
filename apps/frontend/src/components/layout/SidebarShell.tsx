'use client';

import { BrandLogo } from '@/components/layout/BrandLogo';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoLogOutOutline,
} from 'react-icons/io5';

const STORAGE_KEY = 'provix-sidebar-collapsed';

type TooltipState = {
  label: string;
  description?: string;
  top: number;
  left: number;
};

type SidebarContextValue = {
  collapsed: boolean;
  setCollapsed: (next: boolean) => void;
  toggleCollapsed: () => void;
  showTooltip: (el: HTMLElement, label: string, description?: string) => void;
  hideTooltip: () => void;
};

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function useSidebarShell() {
  const ctx = useContext(SidebarContext);
  if (!ctx) {
    throw new Error('useSidebarShell must be used within SidebarShell');
  }
  return ctx;
}

type SidebarShellProps = {
  brandTitle: string;
  brandLogo?: string | null;
  compactLogo?: string | null;
  brandSubtitle?: string;
  children: React.ReactNode;
  onLogout: () => void;
  versionLabel?: string;
  isMobileDrawer?: boolean;
};

export function SidebarShell({
  brandTitle,
  brandLogo,
  compactLogo,
  brandSubtitle,
  children,
  onLogout,
  versionLabel,
  isMobileDrawer = false,
}: SidebarShellProps) {
  const [collapsedState, setCollapsedState] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === '1') setCollapsedState(true);
    } catch {
      // ignora erro de localStorage
    }
  }, []);

  const collapsed = isMobileDrawer ? false : collapsedState;

  const setCollapsed = useCallback((next: boolean) => {
    setCollapsedState(next);
    setTooltip(null);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // ignora erro de localStorage
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed(!collapsedState);
  }, [collapsedState, setCollapsed]);

  const showTooltip = useCallback(
    (el: HTMLElement, label: string, description?: string) => {
      if (!collapsed) return;
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      const rect = el.getBoundingClientRect();
      setTooltip({
        label,
        description,
        top: rect.top + rect.height / 2,
        left: rect.right + 12,
      });
    },
    [collapsed],
  );

  const hideTooltip = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setTooltip(null);
    }, 40);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const appVersion =
    versionLabel ??
    `Versão v${process.env.NEXT_PUBLIC_APP_VERSION ?? '1.2.0'}-${new Date().getFullYear()}`;

  const ctxValue = useMemo<SidebarContextValue>(
    () => ({
      collapsed,
      setCollapsed,
      toggleCollapsed,
      showTooltip,
      hideTooltip,
    }),
    [collapsed, setCollapsed, toggleCollapsed, showTooltip, hideTooltip],
  );

  return (
    <SidebarContext.Provider value={ctxValue}>
      <aside
        className={`relative flex h-full max-h-full flex-col overflow-hidden transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[74px]' : 'w-[236px] max-w-[85vw]'
        } ${
          isMobileDrawer
            ? 'rounded-r-[22px]'
            : 'rounded-[22px]'
        }`}
        style={{
          backgroundColor: 'var(--sidebar-bg)',
          border: '1px solid var(--sidebar-border)',
          boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)',
        }}
      >
        {/* Topo fixo */}
        <div
          className={`flex flex-shrink-0 items-center border-b px-3.5 py-4 ${
            collapsed ? 'justify-center' : 'justify-between gap-2'
          }`}
          style={{ borderColor: 'var(--sidebar-border)' }}
        >
          <Link
            href="/dashboard"
            aria-label={`Ir para o painel de ${brandTitle}`}
            className={`flex min-w-0 items-center gap-2.5 ${collapsed ? 'justify-center' : ''}`}
            onMouseEnter={(e) => showTooltip(e.currentTarget, brandTitle, brandSubtitle || 'Ir para Dashboard')}
            onMouseLeave={hideTooltip}
          >
            <div className="min-w-0">
              <BrandLogo
                src={brandLogo}
                compactSrc={compactLogo}
                name={brandTitle}
                compact={collapsed}
                className={collapsed ? 'h-8 w-8 object-contain' : 'h-9 w-36 object-contain object-left'}
              />
              {!collapsed && brandSubtitle && (
                <div className="text-[10px] font-medium" style={{ color: 'var(--muted-foreground)' }}>
                  {brandSubtitle}
                </div>
              )}
            </div>
          </Link>

          {!isMobileDrawer && !collapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-black/[0.05] hover:text-gray-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
              aria-label="Colapsar menu lateral"
              title="Colapsar menu"
            >
              <IoChevronBackOutline size={15} />
            </button>
          )}
        </div>

        {!isMobileDrawer && collapsed && (
          <div className="flex flex-shrink-0 justify-center pt-2">
            <button
              type="button"
              onClick={toggleCollapsed}
              onMouseEnter={(e) => showTooltip(e.currentTarget, 'Expandir menu', 'Mostrar rótulos do menu')}
              onMouseLeave={hideTooltip}
              className="flex h-7 w-10 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-black/[0.05] hover:text-gray-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
              aria-label="Expandir menu lateral"
            >
              <IoChevronForwardOutline size={15} />
            </button>
          </div>
        )}

        {/* Navegação com rolagem própria */}
        <nav className="custom-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-2.5 py-3">
          {children}
        </nav>

        {/* Rodapé fixo */}
        <div
          className="flex-shrink-0 border-t px-2.5 py-3"
          style={{ borderColor: 'var(--sidebar-border)' }}
        >
          <button
            type="button"
            onClick={onLogout}
            onMouseEnter={(e) => showTooltip(e.currentTarget, 'Sair', 'Encerrar sessão atual')}
            onMouseLeave={hideTooltip}
            className={`sidebar-item w-full text-left hover:!bg-red-50 hover:!text-red-600 dark:hover:!bg-red-950/30 dark:hover:!text-red-400 ${
              collapsed ? 'justify-center px-0' : ''
            }`}
          >
            <IoLogOutOutline size={18} className="flex-shrink-0" />
            {!collapsed && <span>Sair</span>}
          </button>

          {!collapsed && (
            <div className="mt-1.5 px-3 text-[11px] font-medium text-gray-400 dark:text-white/35">
              {appVersion}
            </div>
          )}
        </div>
      </aside>

      {/* Toast/Tooltip flutuante no hover quando colapsado */}
      {mounted &&
        collapsed &&
        tooltip &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed z-[9999] -translate-y-1/2"
            style={{ top: tooltip.top, left: tooltip.left }}
          >
            <div className="relative flex items-center gap-2 rounded-xl border border-white/10 bg-[#111215] px-3 py-2 text-white shadow-xl">
              <span
                className="absolute -left-1.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rotate-45 border-b border-l border-white/10 bg-[#111215]"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="whitespace-nowrap text-xs font-semibold leading-tight">
                  {tooltip.label}
                </div>
                {tooltip.description && (
                  <div className="mt-0.5 whitespace-nowrap text-[10px] text-white/60 leading-tight">
                    {tooltip.description}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </SidebarContext.Provider>
  );
}

type SidebarNavLinkProps = {
  href: string;
  label: string;
  description?: string;
  icon: React.ReactNode;
  active: boolean;
  onClick?: () => void;
  dataTour?: string;
};

export function SidebarNavLink({
  href,
  label,
  description,
  icon,
  active,
  onClick,
  dataTour,
}: SidebarNavLinkProps) {
  const { collapsed, showTooltip, hideTooltip } = useSidebarShell();

  return (
    <Link href={href} onClick={onClick} data-tour={dataTour} className="block">
      <div
        onMouseEnter={(e) => showTooltip(e.currentTarget, label, description)}
        onMouseLeave={hideTooltip}
        className={`sidebar-item ${active ? 'active' : ''} ${
          collapsed ? 'justify-center px-0' : ''
        }`}
      >
        <span className="!flex !flex-none items-center justify-center">{icon}</span>
        {!collapsed && <span>{label}</span>}
      </div>
    </Link>
  );
}

type SidebarNavGroupProps = {
  label: string;
  description?: string;
  icon: React.ReactNode;
  open: boolean;
  active?: boolean;
  onToggle: () => void;
  dataTour?: string;
  children: React.ReactNode;
};

export function SidebarNavGroup({
  label,
  description,
  icon,
  open,
  active = false,
  onToggle,
  dataTour,
  children,
}: SidebarNavGroupProps) {
  const { collapsed, setCollapsed, showTooltip, hideTooltip } = useSidebarShell();

  const handleClick = () => {
    if (collapsed) {
      setCollapsed(false);
      if (!open) onToggle();
      return;
    }
    onToggle();
  };

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={handleClick}
        onMouseEnter={(e) => showTooltip(e.currentTarget, label, description)}
        onMouseLeave={hideTooltip}
        data-tour={dataTour}
        className={`sidebar-item w-full text-left ${active ? 'active' : ''} ${
          collapsed ? 'justify-center px-0' : ''
        }`}
      >
        <span className="!flex !flex-none items-center justify-center">{icon}</span>
        {!collapsed && (
          <>
            <span>{label}</span>
            <IoChevronDownOutline
              size={14}
              className={`ml-auto flex-shrink-0 transition-transform duration-150 ${
                open ? 'rotate-180' : ''
              }`}
            />
          </>
        )}
      </button>

      {!collapsed && open && <div className="sidebar-sub">{children}</div>}
    </div>
  );
}
