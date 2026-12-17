'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  IoBuildOutline,
  IoCubeOutline,
  IoDocumentTextOutline,
  IoGitNetworkOutline,
  IoGridOutline,
  IoLogoUsd,
  IoPeopleOutline,
  IoPersonAddOutline,
  IoScaleOutline,
  IoSearchOutline,
  IoSettingsOutline,
} from 'react-icons/io5';
import { useAuth } from '@/hooks/useAuth';
import { canAccessModule } from '@/lib/permissions';
import { useStockPermission } from '@/hooks/useStockPermission';
import { REPORT_MENU } from '@/lib/report-config';
import {
  SidebarNavGroup,
  SidebarNavLink,
  SidebarShell,
} from './SidebarShell';

const financeiroItems = [
  { href: '/financeiro', label: 'Faturas' },
  { href: '/financeiro/nfcom', label: 'NFCom' },
  { href: '/financeiro/contratos', label: 'Modelos de Contrato' },
];

const financeiroEmpresaItems = [
  { href: '/financeiro/empresa', label: 'Dashboard' },
  { href: '/financeiro/empresa/caixa', label: 'Caixa' },
  { href: '/financeiro/empresa/contas-pagar', label: 'Contas a Pagar' },
  { href: '/financeiro/empresa/contas-receber', label: 'Contas a Receber' },
  { href: '/financeiro/empresa/lancamentos', label: 'Lancamentos' },
  { href: '/financeiro/empresa/financiamentos', label: 'Financiamentos' },
  { href: '/financeiro/empresa/categorias', label: 'Categorias' },
];

const estoqueItems: Array<{
  href: string;
  label: string;
  children?: { href: string; label: string }[];
}> = [
  { href: '/estoque/leitura', label: 'Leitura Rapida' },
  { href: '/estoque/entrada', label: 'Entrada de Estoque' },
  { href: '/estoque/locais', label: 'Locais' },
  { href: '/estoque/produtos', label: 'Produtos' },
  {
    href: '/estoque/relatorios/saldo',
    label: 'Relatorios',
    children: [
      { href: '/estoque/relatorios/saldo', label: 'Saldo de Estoque' },
      { href: '/estoque/relatorios/movimentacoes', label: 'Movimentacoes' },
      { href: '/estoque/relatorios/pendentes-recolhimento', label: 'Pendentes de Recolhimento' },
    ],
  },
];

const configItems: Array<{
  href: string;
  label: string;
  children?: { href: string; label: string }[];
}> = [
  { href: '/configuracoes/empresa', label: 'Dados da Empresa' },
  { href: '/configuracoes/planos', label: 'Planos de Servico' },
  { href: '/configuracoes/gateway', label: 'Gateway de Pagamento' },
  { href: '/configuracoes/portadores', label: 'Contas Portadoras' },
  { href: '/configuracoes/sms', label: 'SMS e WhatsApp' },
  { href: '/configuracoes/api-keys', label: 'Chaves de API' },
  {
    href: '/configuracoes/nfcom',
    label: 'Fiscal NFCom',
    children: [{ href: '/configuracoes/nfcom/grupos-fiscais', label: 'Grupos Fiscais' }],
  },
  { href: '/configuracoes/usuarios', label: 'Usuarios' },
  { href: '/configuracoes/logs-acesso', label: 'Logs de Acesso' },
  { href: '/configuracoes/manual', label: 'Manual de Operacao' },
];

type SidebarSection = 'financeiro' | 'relatorios' | 'anatel' | 'estoque' | 'configuracoes';

function sectionFromPath(pathname: string): SidebarSection | null {
  if (pathname.startsWith('/financeiro')) return 'financeiro';
  if (pathname.startsWith('/relatorios')) return 'relatorios';
  if (pathname.startsWith('/anatel')) return 'anatel';
  if (pathname.startsWith('/estoque')) return 'estoque';
  if (pathname.startsWith('/configuracoes')) return 'configuracoes';
  return null;
}

type Props = {
  brandLogo?: string | null;
  compactLogo?: string | null;
  onNavigate?: () => void;
  isMobileDrawer?: boolean;
};

export default function ProviderSidebar({ brandLogo, compactLogo, onNavigate, isMobileDrawer }: Props) {
  const pathname = usePathname();
  const { user, logout, permissions } = useAuth();
  const { canView: canViewStock, canCreate: canCreateStock } = useStockPermission();
  const canDashboard = canAccessModule(permissions, 'dashboard');
  const canClients = canAccessModule(permissions, 'clients');
  const canOs = canAccessModule(permissions, 'service_orders');
  const canFinancial = canAccessModule(permissions, 'financial');
  const canReports = canAccessModule(permissions, 'reports');
  const canNetwork = canAccessModule(permissions, 'network');
  const canSettings = canAccessModule(permissions, 'settings');
  const [openSection, setOpenSection] = useState<SidebarSection | null>(() => sectionFromPath(pathname));

  const toggleSection = (section: SidebarSection) => {
    setOpenSection((current) => (current === section ? null : section));
  };

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  const handleLogout = () => {
    onNavigate?.();
    logout();
  };

  const visibleEstoqueItems = canViewStock
    ? estoqueItems.filter((item) => {
        if (item.href === '/estoque/entrada') return canCreateStock;
        return true;
      })
    : [];

  const brandName = user?.provider?.name || 'Provix';

  return (
    <SidebarShell
      brandTitle={brandName}
      brandLogo={brandLogo}
      compactLogo={compactLogo}
      onLogout={handleLogout}
      isMobileDrawer={isMobileDrawer}
    >
      {canDashboard && (
        <SidebarNavLink
          href="/dashboard"
          label="Dashboard"
          description="Visão geral do provedor"
          icon={<IoGridOutline size={18} />}
          active={isActive('/dashboard')}
          onClick={onNavigate}
          dataTour="dashboard"
        />
      )}

      {canClients && (
        <SidebarNavLink
          href="/clientes"
          label="Clientes"
          description="Base e contratos ativos"
          icon={<IoPeopleOutline size={18} />}
          active={isActive('/clientes')}
          onClick={onNavigate}
          dataTour="clientes"
        />
      )}

      {canClients && (
        <SidebarNavLink
          href="/pre-cadastro"
          label="Pré-cadastro"
          description="Solicitações pendentes"
          icon={<IoPersonAddOutline size={18} />}
          active={isActive('/pre-cadastro')}
          onClick={onNavigate}
        />
      )}

      {canClients && (
        <SidebarNavLink
          href="/consulta"
          label="Consulta"
          description="Pesquisa detalhada"
          icon={<IoSearchOutline size={18} />}
          active={pathname === '/consulta'}
          onClick={onNavigate}
        />
      )}

      {canOs && (
        <SidebarNavLink
          href="/os"
          label="Ordens de Serviço"
          description="Atendimentos e instalações"
          icon={<IoBuildOutline size={18} />}
          active={isActive('/os')}
          onClick={onNavigate}
          dataTour="os"
        />
      )}

      {canFinancial && (
        <SidebarNavGroup
          label="Financeiro"
          description="Faturas, NFCom e caixa"
          icon={<IoLogoUsd size={18} />}
          open={openSection === 'financeiro'}
          active={pathname.startsWith('/financeiro')}
          onToggle={() => toggleSection('financeiro')}
          dataTour="financeiro"
        >
          {financeiroItems.map((item) => (
            <Link key={item.href} href={item.href} onClick={onNavigate}>
              <div
                className={`sidebar-item py-1.5 text-xs${
                  pathname === item.href || (item.href !== '/financeiro' && pathname.startsWith(item.href))
                    ? ' active'
                    : ''
                }`}
              >
                <span>{item.label}</span>
              </div>
            </Link>
          ))}
          <div className="px-2 py-1">
            <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/35">
              Empresa
            </div>
            {financeiroEmpresaItems.map((item) => (
              <Link key={item.href} href={item.href} onClick={onNavigate}>
                <div
                  className={`sidebar-item py-1.5 text-xs${
                    pathname === item.href || pathname.startsWith(item.href + '/')
                      ? ' active'
                      : ''
                  }`}
                >
                  <span>{item.label}</span>
                </div>
              </Link>
            ))}
          </div>
        </SidebarNavGroup>
      )}

      {canReports && (
        <SidebarNavGroup
          label="Relatórios"
          description="Indicadores e exportações"
          icon={<IoDocumentTextOutline size={18} />}
          open={openSection === 'relatorios'}
          active={pathname.startsWith('/relatorios')}
          onToggle={() => toggleSection('relatorios')}
          dataTour="relatorios"
        >
          <Link href="/relatorios" onClick={onNavigate}>
            <div className={`sidebar-item py-1.5 text-xs${pathname === '/relatorios' ? ' active' : ''}`}>
              <span>Visao Geral</span>
            </div>
          </Link>
          {REPORT_MENU.map((group) => (
            <div key={group.label} className="px-2 py-1">
              <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/35">
                {group.label}
              </div>
              {group.items.map((item) => (
                <Link key={item.href} href={item.href} onClick={onNavigate}>
                  <div className={`sidebar-item py-1.5 text-xs${pathname === item.href ? ' active' : ''}`}>
                    <span>{item.label}</span>
                  </div>
                </Link>
              ))}
            </div>
          ))}
        </SidebarNavGroup>
      )}

      {canReports && (
        <SidebarNavGroup
          label="Anatel"
          description="Pendências e arquivos DICI"
          icon={<IoScaleOutline size={18} />}
          open={openSection === 'anatel'}
          active={pathname.startsWith('/anatel')}
          onToggle={() => toggleSection('anatel')}
        >
          <Link href="/anatel/dici/pendencias" onClick={onNavigate}>
            <div
              className={`sidebar-item py-1.5 text-xs${
                pathname.startsWith('/anatel/dici/pendencias') ? ' active' : ''
              }`}
            >
              <span>Pendencias DICI</span>
            </div>
          </Link>
          <Link href="/anatel/dici/gerar" onClick={onNavigate}>
            <div
              className={`sidebar-item py-1.5 text-xs${
                pathname.startsWith('/anatel/dici/gerar') ? ' active' : ''
              }`}
            >
              <span>Gerar arquivo DICI</span>
            </div>
          </Link>
        </SidebarNavGroup>
      )}

      {visibleEstoqueItems.length > 0 && (
        <SidebarNavGroup
          label="Estoque"
          description="Equipamentos e movimentações"
          icon={<IoCubeOutline size={18} />}
          open={openSection === 'estoque'}
          active={pathname.startsWith('/estoque')}
          onToggle={() => toggleSection('estoque')}
        >
          {visibleEstoqueItems.map((item) => (
            <div key={item.href}>
              <Link href={item.href} onClick={onNavigate}>
                <div className={`sidebar-item py-1.5 text-xs${isActive(item.href) ? ' active' : ''}`}>
                  <span>{item.label}</span>
                </div>
              </Link>
              {item.children?.map((child) => (
                <Link key={child.href} href={child.href} onClick={onNavigate}>
                  <div
                    className={`sidebar-item py-1.5 pl-6 text-xs${
                      pathname === child.href || pathname.startsWith(child.href + '/')
                        ? ' active'
                        : ''
                    }`}
                  >
                    <span>{child.label}</span>
                  </div>
                </Link>
              ))}
            </div>
          ))}
        </SidebarNavGroup>
      )}

      {(canNetwork || canSettings) && (
        <SidebarNavLink
          href="/rede"
          label="Rede"
          description="NAS, OLTs, POPs e VPN"
          icon={<IoGitNetworkOutline size={18} />}
          active={isActive('/rede')}
          onClick={onNavigate}
          dataTour="rede"
        />
      )}

      {canSettings && (
        <SidebarNavGroup
          label="Configurações"
          description="Empresa, planos e usuários"
          icon={<IoSettingsOutline size={18} />}
          open={openSection === 'configuracoes'}
          active={pathname.startsWith('/configuracoes')}
          onToggle={() => toggleSection('configuracoes')}
          dataTour="configuracoes"
        >
          {configItems.map((item) => (
            <div key={item.href}>
              <Link href={item.href} onClick={onNavigate}>
                <div className={`sidebar-item py-1.5 text-xs${isActive(item.href) ? ' active' : ''}`}>
                  <span>{item.label}</span>
                </div>
              </Link>
              {item.children?.map((child) => (
                <Link key={child.href} href={child.href} onClick={onNavigate}>
                  <div
                    className={`sidebar-item py-1.5 pl-6 text-xs${
                      pathname === child.href || pathname.startsWith(child.href + '/') ? ' active' : ''
                    }`}
                  >
                    <span>{child.label}</span>
                  </div>
                </Link>
              ))}
            </div>
          ))}
        </SidebarNavGroup>
      )}
    </SidebarShell>
  );
}
