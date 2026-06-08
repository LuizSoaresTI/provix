'use client';

import { useAuth } from '@/hooks/useAuth';
import { useTheme } from 'next-themes';
import { Sun, Moon, LogOut, Menu } from 'lucide-react';
import { ChangelogButton } from './ChangelogModal';

interface TopBarProps {
  onMenuClick?: () => void;
}

export default function TopBar({ onMenuClick }: TopBarProps) {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();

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
        <ChangelogButton />
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="btn-neutral flex h-8 w-8 items-center justify-center p-0"
          aria-label="Alternar tema"
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        <div className="flex items-center gap-2">
          <div className="provix-avatar h-7 w-7 text-xs">{user?.name?.slice(0, 2).toUpperCase()}</div>
          <span className="hidden text-sm text-white/60 md:block">
            {user?.name}
          </span>
        </div>

        <button type="button" onClick={logout} className="btn-neutral flex h-8 w-8 items-center justify-center p-0 hover:text-red-600">
          <LogOut size={16} />
        </button>
      </div>
    </header>
  );
}
