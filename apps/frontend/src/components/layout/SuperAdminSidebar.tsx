'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { LayoutDashboard, Building2, CreditCard, Receipt, LogOut, Database, Book, FileArchive, Headphones, Users } from 'lucide-react';

const menuItems = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/super-admin/usuarios', label: 'Usuarios', icon: Users },
  { href: '/provedores', label: 'Provedores', icon: Building2 },
  { href: '/suporte', label: 'Suporte ao Cliente', icon: Headphones },
  { href: '/super-admin/mkauth-import', label: 'Importar MK-Auth', icon: FileArchive },
  { href: '/planos', label: 'Faixas de Preco', icon: CreditCard },
  { href: '/faturamento', label: 'Faturamento', icon: Receipt },
  { href: '/super-admin/migrations', label: 'Migrations', icon: Database },
  { href: '/super-admin/configuracoes/manual', label: 'Manual Dev', icon: Book },
];

type Props = {
  onNavigate?: () => void;
};

export default function SuperAdminSidebar({ onNavigate }: Props) {
  const pathname = usePathname();
  const { logout } = useAuth();

  const handleLogout = () => {
    onNavigate?.();
    logout();
  };

  return (
    <aside
      style={{ backgroundColor: 'var(--sidebar-bg)' }}
      className="flex h-full w-60 max-w-[85vw] min-h-screen flex-col overflow-x-hidden overflow-y-auto py-4"
    >
      <div className="mb-6 px-4">
        <span className="text-xl font-bold" style={{ color: '#DC2626' }}>
          Provix
        </span>
        <span className="mt-0.5 block text-xs" style={{ color: '#6b7280' }}>
          Super Admin
        </span>
      </div>

      <nav className="min-w-0 flex-1 space-y-0.5 overflow-x-hidden">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
          return (
            <Link key={item.href} href={item.href} onClick={onNavigate}>
              <div className="sidebar-item" style={isActive ? { backgroundColor: 'var(--sidebar-active)', color: '#ffffff' } : {}}>
                <Icon size={18} className="flex-shrink-0" />
                <span>{item.label}</span>
              </div>
            </Link>
          );
        })}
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
