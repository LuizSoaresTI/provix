'use client';

import { usePathname } from 'next/navigation';
import {
  IoArchiveOutline,
  IoBookOutline,
  IoBusinessOutline,
  IoCardOutline,
  IoGridOutline,
  IoHeadsetOutline,
  IoPeopleOutline,
  IoReceiptOutline,
  IoServerOutline,
} from 'react-icons/io5';
import { useAuth } from '@/hooks/useAuth';
import { SidebarNavLink, SidebarShell } from './SidebarShell';

const menuItems = [
  { href: '/dashboard', label: 'Dashboard', description: 'Visão geral da plataforma', icon: IoGridOutline },
  { href: '/super-admin/usuarios', label: 'Usuários', description: 'Contas administrativas', icon: IoPeopleOutline },
  { href: '/provedores', label: 'Provedores', description: 'Tenants e status', icon: IoBusinessOutline },
  { href: '/suporte', label: 'Suporte ao Cliente', description: 'Acesso NOC assistido', icon: IoHeadsetOutline },
  { href: '/super-admin/mkauth-import', label: 'Importar MK-Auth', description: 'Migração de dados', icon: IoArchiveOutline },
  { href: '/planos', label: 'Faixas de Preço', description: 'Planos SaaS', icon: IoCardOutline },
  { href: '/faturamento', label: 'Faturamento', description: 'Cobranças SaaS', icon: IoReceiptOutline },
  { href: '/super-admin/migrations', label: 'Migrations', description: 'Banco e versionamento', icon: IoServerOutline },
  { href: '/super-admin/configuracoes/manual', label: 'Manual Dev', description: 'Documentação técnica', icon: IoBookOutline },
];

type Props = {
  onNavigate?: () => void;
  isMobileDrawer?: boolean;
};

export default function SuperAdminSidebar({ onNavigate, isMobileDrawer }: Props) {
  const pathname = usePathname();
  const { logout } = useAuth();

  const handleLogout = () => {
    onNavigate?.();
    logout();
  };

  return (
    <SidebarShell
      brandTitle="Provix"
      brandSubtitle="Super Admin"
      onLogout={handleLogout}
      isMobileDrawer={isMobileDrawer}
    >
      {menuItems.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(item.href + '/');
        return (
          <SidebarNavLink
            key={item.href}
            href={item.href}
            label={item.label}
            description={item.description}
            icon={<Icon size={18} />}
            active={active}
            onClick={onNavigate}
          />
        );
      })}
    </SidebarShell>
  );
}
