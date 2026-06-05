'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { LayoutDashboard, Users, Receipt, HeadphonesIcon, Network, Settings, LogOut, ChevronDown } from 'lucide-react';
import { useState } from 'react';

const financeiroItems = [
  { href: '/financeiro', label: 'Faturas' },
  { href: '/financeiro/contratos', label: 'Modelos de Contrato' },
];

const configItems = [
  { href: '/configuracoes/empresa', label: 'Dados da Empresa' },
  { href: '/configuracoes/planos', label: 'Planos de Servico' },
  { href: '/configuracoes/gateway', label: 'Gateway de Pagamento' },
  { href: '/configuracoes/usuarios', label: 'Usuarios' },
];

type Props = {
  onNavigate?: () => void;
};

export default function ProviderSidebar({ onNavigate }: Props) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [finOpen, setFinOpen] = useState(pathname.startsWith('/financeiro'));
  const [configOpen, setConfigOpen] = useState(pathname.startsWith('/configuracoes'));

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  const handleLogout = () => {
    onNavigate?.();
    logout();
  };

  return (
    <aside
      style={{ backgroundColor: 'var(--sidebar-bg)' }}
      className="flex h-full w-60 max-w-[85vw] min-h-screen flex-col overflow-x-hidden overflow-y-auto py-4"
    >
      <div className="mb-6 min-w-0 px-4">
        {user?.provider ? (
          <div className="flex min-w-0 items-center gap-2">
            <div
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
              style={{ backgroundColor: '#DC2626' }}
            >
              {user.provider.name?.slice(0, 2).toUpperCase()}
            </div>
            <span className="truncate text-sm font-medium text-white">{user.provider.name}</span>
          </div>
        ) : (
          <span className="text-xl font-bold" style={{ color: '#DC2626' }}>
            Provix
          </span>
        )}
      </div>

      <nav className="min-w-0 flex-1 space-y-0.5 overflow-x-hidden">
        <Link href="/dashboard" onClick={onNavigate}>
          <div className="sidebar-item" style={isActive('/dashboard') ? { backgroundColor: 'var(--sidebar-active)', color: '#ffffff' } : {}}>
            <LayoutDashboard size={18} className="flex-shrink-0" />
            <span>Dashboard</span>
          </div>
        </Link>

        <Link href="/clientes" onClick={onNavigate}>
          <div className="sidebar-item" style={isActive('/clientes') ? { backgroundColor: 'var(--sidebar-active)', color: '#ffffff' } : {}}>
            <Users size={18} className="flex-shrink-0" />
            <span>Clientes</span>
          </div>
        </Link>

        <div className="min-w-0">
          <button type="button" onClick={() => setFinOpen(!finOpen)} className="sidebar-item w-full text-left">
            <Receipt size={18} className="flex-shrink-0" />
            <span>Financeiro</span>
            <ChevronDown size={14} className={`ml-auto flex-shrink-0 transition-transform ${finOpen ? 'rotate-180' : ''}`} />
          </button>
          {finOpen && (
            <div className="ml-3 min-w-0 space-y-0.5 border-l border-gray-800 pl-2">
              {financeiroItems.map((item) => (
                <Link key={item.href} href={item.href} onClick={onNavigate}>
                  <div
                    className="sidebar-item py-2 text-xs"
                    style={
                      pathname === item.href || (item.href !== '/financeiro' && pathname.startsWith(item.href))
                        ? { backgroundColor: 'var(--sidebar-active)', color: '#ffffff' }
                        : {}
                    }
                  >
                    <span>{item.label}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <Link href="/suporte" onClick={onNavigate}>
          <div className="sidebar-item" style={isActive('/suporte') ? { backgroundColor: 'var(--sidebar-active)', color: '#ffffff' } : {}}>
            <HeadphonesIcon size={18} className="flex-shrink-0" />
            <span>Suporte</span>
          </div>
        </Link>

        <Link href="/rede" onClick={onNavigate}>
          <div className="sidebar-item" style={isActive('/rede') ? { backgroundColor: 'var(--sidebar-active)', color: '#ffffff' } : {}}>
            <Network size={18} className="flex-shrink-0" />
            <span>Rede</span>
          </div>
        </Link>

        <div className="min-w-0">
          <button type="button" onClick={() => setConfigOpen(!configOpen)} className="sidebar-item w-full text-left">
            <Settings size={18} className="flex-shrink-0" />
            <span>Configuracoes</span>
            <ChevronDown size={14} className={`ml-auto flex-shrink-0 transition-transform ${configOpen ? 'rotate-180' : ''}`} />
          </button>
          {configOpen && (
            <div className="ml-3 min-w-0 space-y-0.5 border-l border-gray-800 pl-2">
              {configItems.map((item) => (
                <Link key={item.href} href={item.href} onClick={onNavigate}>
                  <div
                    className="sidebar-item py-2 text-xs"
                    style={isActive(item.href) ? { backgroundColor: 'var(--sidebar-active)', color: '#ffffff' } : {}}
                  >
                    <span>{item.label}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </nav>

      <div className="min-w-0 border-t px-2 pt-4" style={{ borderColor: '#1f2937' }}>
        <button type="button" onClick={handleLogout} className="sidebar-item w-full text-left" style={{ color: '#ef4444' }}>
          <LogOut size={18} className="flex-shrink-0" />
          <span>Sair</span>
        </button>
      </div>
    </aside>
  );
}
