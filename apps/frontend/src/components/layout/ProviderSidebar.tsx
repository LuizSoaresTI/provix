'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { canAccessModule } from '@/lib/permissions';
import { useStockPermission } from '@/hooks/useStockPermission';
import {
  LayoutDashboard,
  Search,
  UserPlus,
  Users,
  Receipt,
  ClipboardList,
  Network,
  Settings,
  LogOut,
  ChevronDown,
  BarChart3,
  Package,
  Scale,
} from 'lucide-react';
import { useState } from 'react';
import { REPORT_MENU } from '@/lib/report-config';
import { GlobalSearch } from './GlobalSearch';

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
  onNavigate?: () => void;
};

export default function ProviderSidebar({ onNavigate }: Props) {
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

  const finOpen = openSection === 'financeiro';
  const relOpen = openSection === 'relatorios';
  const anatelOpen = openSection === 'anatel';
  const estoqueOpen = openSection === 'estoque';
  const configOpen = openSection === 'configuracoes';

  const toggleSection = (section: SidebarSection) => {
    setOpenSection((current) => (current === section ? null : section));
  };

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  const handleLogout = () => {
    onNavigate?.();
    logout();
  };

  const itemClass = (href: string, exact?: boolean) => {
    const active = exact ? pathname === href : isActive(href);
    return `sidebar-item${active ? ' active' : ''}`;
  };

  const visibleEstoqueItems = canViewStock
    ? estoqueItems.filter((item) => {
        if (item.href === '/estoque/entrada') return canCreateStock;
        return true;
      })
    : [];

  return (
    <aside
      className="flex h-full w-60 max-w-[85vw] min-h-screen flex-col border-r py-4"
      style={{
        backgroundColor: 'var(--sidebar-bg)',
        borderColor: 'var(--sidebar-border)',
        overflow: 'visible',
        position: 'relative',
        zIndex: 10,
      }}
    >
      <div className="mb-6 min-w-0 px-4">
        {user?.provider ? (
          <div className="flex min-w-0 items-center gap-2">
            <div className="provix-avatar h-8 w-8 text-xs">{user.provider.name?.slice(0, 2).toUpperCase()}</div>
            <span className="truncate text-sm font-medium" style={{ color: 'var(--sidebar-title)' }}>
              {user.provider.name}
            </span>
          </div>
        ) : (
          <span className="text-xl font-bold" style={{ color: 'var(--primary)' }}>
            Provix
          </span>
        )}
      </div>

      {canClients && <GlobalSearch />}

      <div style={{ height: '0.5px', background: 'rgba(255,255,255,0.07)', margin: '4px 8px' }} />

      <nav className="min-w-0 flex-1 space-y-0.5 overflow-x-hidden overflow-y-auto">
        {canDashboard && (
        <Link href="/dashboard" onClick={onNavigate} data-tour="dashboard">
          <div className={itemClass('/dashboard')}>
            <LayoutDashboard size={18} className="flex-shrink-0" />
            <span>Dashboard</span>
          </div>
        </Link>
        )}

        {canClients && (
        <Link href="/clientes" onClick={onNavigate} data-tour="clientes">
          <div className={itemClass('/clientes')}>
            <Users size={18} className="flex-shrink-0" />
            <span>Clientes</span>
          </div>
        </Link>
        )}

        {canClients && (
        <Link href="/pre-cadastro" onClick={onNavigate}>
          <div className={itemClass('/pre-cadastro')}>
            <UserPlus size={18} className="flex-shrink-0" />
            <span>Pre-cadastro</span>
          </div>
        </Link>
        )}

        {canClients && (
        <Link href="/consulta" onClick={onNavigate}>
          <div className={itemClass('/consulta', true)}>
            <Search size={18} className="flex-shrink-0" />
            <span>Consulta</span>
          </div>
        </Link>
        )}

        {canOs && (
        <Link href="/os" onClick={onNavigate} data-tour="os">
          <div className={itemClass('/os')}>
            <ClipboardList size={18} className="flex-shrink-0" />
            <span>Ordens de Servico</span>
          </div>
        </Link>
        )}

        {canFinancial && (
        <div className="min-w-0">
          <button type="button" onClick={() => toggleSection('financeiro')} className="sidebar-item w-full text-left" data-tour="financeiro">
            <Receipt size={18} className="flex-shrink-0" />
            <span>Financeiro</span>
            <ChevronDown size={14} className={`ml-auto flex-shrink-0 transition-transform ${finOpen ? 'rotate-180' : ''}`} />
          </button>
          {finOpen && (
            <div className="sidebar-sub">
              {financeiroItems.map((item) => (
                <Link key={item.href} href={item.href} onClick={onNavigate}>
                  <div
                    className={`sidebar-item py-2 text-xs${
                      pathname === item.href || (item.href !== '/financeiro' && pathname.startsWith(item.href))
                        ? ' active'
                        : ''
                    }`}
                  >
                    <span>{item.label}</span>
                  </div>
                </Link>
              ))}
              <div className="px-3 py-1">
                <div className="text-[10px] uppercase tracking-wide text-white/30">Empresa</div>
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
            </div>
          )}
        </div>
        )}

        {canReports && (
        <div className="min-w-0">
          <button type="button" onClick={() => toggleSection('relatorios')} className="sidebar-item w-full text-left" data-tour="relatorios">
            <BarChart3 size={18} className="flex-shrink-0" />
            <span>Relatorios</span>
            <ChevronDown size={14} className={`ml-auto flex-shrink-0 transition-transform ${relOpen ? 'rotate-180' : ''}`} />
          </button>
          {relOpen && (
            <div className="sidebar-sub">
              <Link href="/relatorios" onClick={onNavigate}>
                <div className={`sidebar-item py-2 text-xs${pathname === '/relatorios' ? ' active' : ''}`}>
                  <span>Visao Geral</span>
                </div>
              </Link>
              {REPORT_MENU.map((group) => (
                <div key={group.label} className="px-3 py-1">
                  <div className="text-[10px] uppercase tracking-wide text-white/30">{group.label}</div>
                  {group.items.map((item) => (
                    <Link key={item.href} href={item.href} onClick={onNavigate}>
                      <div className={`sidebar-item py-1.5 text-xs${pathname === item.href ? ' active' : ''}`}>
                        <span>{item.label}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
        )}

        {canReports && (
        <div className="min-w-0">
          <button type="button" onClick={() => toggleSection('anatel')} className="sidebar-item w-full text-left">
            <Scale size={18} className="flex-shrink-0" />
            <span>Anatel</span>
            <ChevronDown size={14} className={`ml-auto flex-shrink-0 transition-transform ${anatelOpen ? 'rotate-180' : ''}`} />
          </button>
          {anatelOpen && (
            <div className="sidebar-sub">
              <Link href="/anatel/dici/pendencias" onClick={onNavigate}>
                <div className={`sidebar-item py-2 text-xs${pathname.startsWith('/anatel/dici/pendencias') ? ' active' : ''}`}>
                  <span>Pendencias DICI</span>
                </div>
              </Link>
              <Link href="/anatel/dici/gerar" onClick={onNavigate}>
                <div className={`sidebar-item py-2 text-xs${pathname.startsWith('/anatel/dici/gerar') ? ' active' : ''}`}>
                  <span>Gerar arquivo DICI</span>
                </div>
              </Link>
            </div>
          )}
        </div>
        )}

        {visibleEstoqueItems.length > 0 && (
        <div className="min-w-0">
          <button type="button" onClick={() => toggleSection('estoque')} className="sidebar-item w-full text-left">
            <Package size={18} className="flex-shrink-0" />
            <span>Estoque</span>
            <ChevronDown size={14} className={`ml-auto flex-shrink-0 transition-transform ${estoqueOpen ? 'rotate-180' : ''}`} />
          </button>
          {estoqueOpen && (
            <div className="sidebar-sub">
              {visibleEstoqueItems.map((item) => (
                <div key={item.href}>
                  <Link href={item.href} onClick={onNavigate}>
                    <div
                      className={`sidebar-item py-2 text-xs${
                        isActive(item.href) ? ' active' : ''
                      }`}
                    >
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
            </div>
          )}
        </div>
        )}

        {(canNetwork || canSettings) && (
        <Link href="/rede" onClick={onNavigate} data-tour="rede">
          <div className={itemClass('/rede')}>
            <Network size={18} className="flex-shrink-0" />
            <span>Rede</span>
          </div>
        </Link>
        )}

        {canSettings && (
        <div className="min-w-0">
          <button type="button" onClick={() => toggleSection('configuracoes')} className="sidebar-item w-full text-left" data-tour="configuracoes">
            <Settings size={18} className="flex-shrink-0" />
            <span>Configuracoes</span>
            <ChevronDown size={14} className={`ml-auto flex-shrink-0 transition-transform ${configOpen ? 'rotate-180' : ''}`} />
          </button>
          {configOpen && (
            <div className="sidebar-sub">
              {configItems.map((item) => (
                <div key={item.href}>
                  <Link href={item.href} onClick={onNavigate}>
                    <div className={`sidebar-item py-2 text-xs${isActive(item.href) ? ' active' : ''}`}>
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
            </div>
          )}
        </div>
        )}
      </nav>

      <div className="min-w-0 border-t px-2 pt-4" style={{ borderColor: 'var(--sidebar-border)' }}>
        <button type="button" onClick={handleLogout} className="sidebar-item w-full text-left" style={{ color: '#ef4444' }}>
          <LogOut size={18} className="flex-shrink-0" />
          <span>Sair</span>
        </button>
      </div>
    </aside>
  );
}
