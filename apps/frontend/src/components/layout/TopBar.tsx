'use client';

import { useAuth } from '@/hooks/useAuth';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { Sun, Moon, LogOut, Menu, Compass } from 'lucide-react';
import { requestProductTour } from '@/lib/product-tour';
import { ChangelogButton } from './ChangelogModal';
import OnlineUsersPopover from './OnlineUsersPopover';
import SignatureAlertsButton from './SignatureAlertsButton';
import { initials } from '@/lib/dashboard-utils';

interface TopBarProps {
  onMenuClick?: () => void;
}

export default function TopBar({ onMenuClick }: TopBarProps) {
  const { user, logout, isProvider } = useAuth();
  const { theme, setTheme } = useTheme();
  const isAdmin = user?.role === 'admin';

  return (
    <header className="provix-topbar">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {onMenuClick && (
          <button
            type="button"
            onClick={onMenuClick}
            className="btn-neutral flex h-8 w-8 items-center justify-center p-0 lg:hidden"
            aria-label="Abrir menu"
          >
            <Menu size={18} />
          </button>
        )}
      </div>

      <div className="flex flex-shrink-0 items-center gap-2 sm:gap-3">
        {isProvider && (
          <button
            type="button"
            onClick={requestProductTour}
            className="btn-neutral flex h-8 w-8 items-center justify-center p-0"
            aria-label="Tour do sistema"
            title="Tour do sistema"
          >
            <Compass size={16} />
          </button>
        )}
        <ChangelogButton />
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="btn-neutral flex h-8 w-8 items-center justify-center p-0"
          aria-label="Alternar tema"
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        {isProvider && <SignatureAlertsButton />}

        {isAdmin && <OnlineUsersPopover />}

        <div className="flex items-center gap-2">
          <div className="relative">
            <div className="provix-avatar h-7 w-7 text-xs">{initials(user?.name || '')}</div>
            <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-green-500 ring-1 ring-black" />
          </div>
          <span className="hidden text-sm text-white/60 md:block">
            {user?.name}
          </span>
          {user?.role === 'super_admin' ? (
            <Link
              href="/super-admin/minha-conta"
              className="text-sm text-white/60 hover:text-white"
            >
              Minha Conta
            </Link>
          ) : (
            <Link
              href="/minha-conta"
              data-tour="minha-conta"
              className="text-sm text-white/60 hover:text-white"
            >
              Minha Conta
            </Link>
          )}
        </div>

        <button type="button" onClick={logout} className="btn-neutral flex h-8 w-8 items-center justify-center p-0 hover:text-red-600">
          <LogOut size={16} />
        </button>
      </div>
    </header>
  );
}
