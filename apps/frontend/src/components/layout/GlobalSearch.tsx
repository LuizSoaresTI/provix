'use client';

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  IoArrowForwardOutline,
  IoBuildOutline,
  IoCloseOutline,
  IoCubeOutline,
  IoDocumentTextOutline,
  IoFileTrayFullOutline,
  IoGitNetworkOutline,
  IoGridOutline,
  IoLogoUsd,
  IoPeopleOutline,
  IoPersonAddOutline,
  IoSearchOutline,
  IoSettingsOutline,
  IoSyncOutline,
} from 'react-icons/io5';
import { globalSearch } from '@/lib/api';
import { formatCpfCnpj } from '@/lib/portal-utils';
import { useAuth } from '@/hooks/useAuth';
import { canAccessModule } from '@/lib/permissions';

type SearchResult = {
  client_id: number;
  client_name: string;
  phone?: string | null;
  cpf_cnpj?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_zip?: string | null;
  contract_id?: number | null;
  pppoe_username?: string | null;
  contract_status?: string | null;
  client_status?: string | null;
};

type QuickAction = {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  keywords: string;
  icon: React.ReactNode;
};

const loginColors: Record<string, string> = {
  active: '#10B981',
  inactive: '#6B7280',
  suspended: '#F59E0B',
  cancelled: '#EF4444',
};

function formatAddress(result: SearchResult): string {
  const parts = [
    result.address_street,
    result.address_number,
    result.address_complement,
    result.address_neighborhood,
    result.address_city,
    result.address_state,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);

  const zip = (result.address_zip || '').trim();
  if (zip) parts.push(`CEP: ${zip}`);

  return parts.join(', ');
}

function formatDoc(cpfCnpj?: string | null): string {
  if (!cpfCnpj) return '';
  const digits = cpfCnpj.replace(/\D/g, '');
  if (!digits) return cpfCnpj;
  return formatCpfCnpj(digits);
}

export function GlobalSearch() {
  const router = useRouter();
  const { permissions, isSuperAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMac, setIsMac] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    setMounted(true);
    setIsMac(typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform));
  }, []);

  // Atalho global Ctrl+K / Cmd+K
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setActiveIndex(0);
      const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  const quickActions = useMemo<QuickAction[]>(() => {
    if (isSuperAdmin) {
      return [
        {
          id: 'sa-dashboard',
          label: 'Dashboard',
          subtitle: 'Visão geral da plataforma',
          href: '/dashboard',
          keywords: 'dashboard inicio home',
          icon: <IoGridOutline size={16} />,
        },
        {
          id: 'sa-providers',
          label: 'Provedores',
          subtitle: 'Gerenciar provedores cadastrados',
          href: '/provedores',
          keywords: 'provedores tenants empresas',
          icon: <IoPeopleOutline size={16} />,
        },
        {
          id: 'sa-faturamento',
          label: 'Faturamento SaaS',
          subtitle: 'Cobranças e faturas',
          href: '/faturamento',
          keywords: 'faturamento cobranca financeiro',
          icon: <IoLogoUsd size={16} />,
        },
      ];
    }

    const actions: QuickAction[] = [];
    if (canAccessModule(permissions, 'dashboard')) {
      actions.push({
        id: 'dash',
        label: 'Dashboard',
        subtitle: 'Painel principal e indicadores',
        href: '/dashboard',
        keywords: 'dashboard inicio painel resumo',
        icon: <IoGridOutline size={16} />,
      });
    }
    if (canAccessModule(permissions, 'clients')) {
      actions.push(
        {
          id: 'new-client',
          label: 'Novo Cliente',
          subtitle: 'Cadastrar novo cliente no sistema',
          href: '/clientes/novo',
          keywords: 'novo cliente cadastrar pessoa',
          icon: <IoPersonAddOutline size={16} />,
        },
        {
          id: 'new-contract',
          label: 'Novo Contrato',
          subtitle: 'Criar contrato para um cliente',
          href: '/contratos/novo',
          keywords: 'novo contrato plano pppoe',
          icon: <IoFileTrayFullOutline size={16} />,
        },
        {
          id: 'clients',
          label: 'Clientes',
          subtitle: 'Listar e gerenciar clientes',
          href: '/clientes',
          keywords: 'clientes base assinantes',
          icon: <IoPeopleOutline size={16} />,
        },
        {
          id: 'consulta',
          label: 'Consulta Avançada',
          subtitle: 'Pesquisa detalhada de contratos e clientes',
          href: '/consulta',
          keywords: 'consulta busca filtro',
          icon: <IoSearchOutline size={16} />,
        },
      );
    }
    if (canAccessModule(permissions, 'service_orders')) {
      actions.push({
        id: 'os',
        label: 'Ordens de Serviço',
        subtitle: 'Chamados técnicos e instalações',
        href: '/os',
        keywords: 'ordens servico os chamados',
        icon: <IoBuildOutline size={16} />,
      });
    }
    if (canAccessModule(permissions, 'financial')) {
      actions.push({
        id: 'financeiro',
        label: 'Financeiro — Faturas',
        subtitle: 'Títulos, boletos e pagamentos',
        href: '/financeiro',
        keywords: 'financeiro faturas boletos pix',
        icon: <IoLogoUsd size={16} />,
      });
    }
    if (canAccessModule(permissions, 'reports')) {
      actions.push({
        id: 'relatorios',
        label: 'Relatórios',
        subtitle: 'Relatórios operacionais e financeiros',
        href: '/relatorios',
        keywords: 'relatorios exportar tr069',
        icon: <IoDocumentTextOutline size={16} />,
      });
    }
    if (canAccessModule(permissions, 'network') || canAccessModule(permissions, 'settings')) {
      actions.push({
        id: 'rede',
        label: 'Rede (NAS / OLT / POP)',
        subtitle: 'Equipamentos de rede e VPN',
        href: '/rede',
        keywords: 'rede nas olt pop vpn mikrotik',
        icon: <IoGitNetworkOutline size={16} />,
      });
    }
    if (canAccessModule(permissions, 'stock')) {
      actions.push({
        id: 'estoque',
        label: 'Estoque — Leitura Rápida',
        subtitle: 'Controle de equipamentos e comodato',
        href: '/estoque/leitura',
        keywords: 'estoque onu roteador comodato',
        icon: <IoCubeOutline size={16} />,
      });
    }
    if (canAccessModule(permissions, 'settings')) {
      actions.push({
        id: 'config',
        label: 'Configurações',
        subtitle: 'Empresa, planos, gateways e usuários',
        href: '/configuracoes/empresa',
        keywords: 'configuracoes empresa planos usuarios gateway',
        icon: <IoSettingsOutline size={16} />,
      });
    }

    return actions;
  }, [isSuperAdmin, permissions]);

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return quickActions.slice(0, 6);
    return quickActions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q),
    );
  }, [query, quickActions]);

  const closeModal = useCallback(() => {
    setOpen(false);
    setQuery('');
    setResults([]);
    setLoading(false);
    clearTimeout(debounceRef.current);
  }, []);

  const handleSearch = useCallback((value: string) => {
    setQuery(value);
    setActiveIndex(0);
    clearTimeout(debounceRef.current);

    const trimmed = value.trim().replace(/^#+/, '');
    const isNumeric = /^\d+$/.test(trimmed);
    const tooShort = isNumeric ? trimmed.length < 1 : trimmed.length < 2;

    if (tooShort) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const { data } = await globalSearch(value.trim());
        setResults(Array.isArray(data) ? data : []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
  }, []);

  const totalItems = results.length + filteredActions.length;

  const navigateToIndex = useCallback(
    (idx: number) => {
      if (idx < results.length) {
        const res = results[idx];
        if (res) {
          closeModal();
          router.push(`/clientes/${res.client_id}`);
        }
        return;
      }
      const action = filteredActions[idx - results.length];
      if (action) {
        closeModal();
        router.push(action.href);
      }
    },
    [results, filteredActions, closeModal, router],
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalItems > 0) setActiveIndex((prev) => (prev + 1) % totalItems);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalItems > 0) setActiveIndex((prev) => (prev - 1 + totalItems) % totalItems);
      return;
    }
    if (e.key === 'Enter' && totalItems > 0) {
      e.preventDefault();
      navigateToIndex(activeIndex);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-tour="busca"
        aria-label="Pesquisar no sistema (Ctrl+K)"
        className="group flex h-10 w-full max-w-[340px] items-center gap-2.5 rounded-xl border border-black/[0.07] bg-white px-3.5 text-left text-[13px] text-gray-400 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all hover:border-black/15 hover:text-gray-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/45 dark:hover:border-white/20 dark:hover:text-white/75"
      >
        <IoSearchOutline size={16} className="flex-shrink-0 text-gray-400 dark:text-white/40" />
        <span className="min-w-0 flex-1 truncate">Contrato, CPF, nome, login...</span>
        <kbd className="hidden flex-shrink-0 items-center gap-0.5 rounded-md border border-black/[0.08] bg-[#F5F6F8] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-gray-500 sm:inline-flex dark:border-white/10 dark:bg-white/[0.07] dark:text-white/60">
          {isMac ? '⌘K' : 'Ctrl K'}
        </kbd>
      </button>

      {mounted &&
        open &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-start justify-center bg-black/40 p-4 pt-[12vh] backdrop-blur-[2px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Pesquisa global do sistema"
          >
            <div className="w-full max-w-[620px] overflow-hidden rounded-2xl border border-black/10 bg-white shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
              {/* Barra de digitação */}
              <div className="flex items-center gap-3 border-b border-black/[0.07] px-4 py-3.5 dark:border-white/10">
                <IoSearchOutline size={18} className="flex-shrink-0 text-gray-400" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => handleSearch(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Buscar por contrato, CPF/CNPJ, nome, login PPPoE ou navegar..."
                  autoComplete="off"
                  spellCheck={false}
                  className="min-w-0 flex-1 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white dark:placeholder:text-white/35"
                />
                {loading && (
                  <IoSyncOutline size={16} className="animate-spin text-primary-ink" />
                )}
                {query && !loading && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setResults([]);
                      setActiveIndex(0);
                      inputRef.current?.focus();
                    }}
                    className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-white"
                    aria-label="Limpar busca"
                  >
                    <IoCloseOutline size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-md border border-black/10 px-1.5 py-0.5 text-[10px] font-medium text-gray-400 hover:text-gray-700 dark:border-white/10 dark:text-white/45 dark:hover:text-white"
                >
                  ESC
                </button>
              </div>

              {/* Lista de resultados + atalhos */}
              <div className="custom-scrollbar max-h-[60vh] overflow-y-auto p-2">
                {results.length > 0 && (
                  <div className="mb-2">
                    <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                      Clientes e Contratos
                    </div>
                    {results.map((result, idx) => {
                      const doc = formatDoc(result.cpf_cnpj);
                      const login = result.pppoe_username || '';
                      const address = formatAddress(result);
                      const dotColor = loginColors[result.contract_status || ''] || '#9CA3AF';
                      const selected = activeIndex === idx;

                      return (
                        <button
                          key={`${result.client_id}-${result.contract_id ?? 'c'}`}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => navigateToIndex(idx)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            selected
                              ? 'bg-[#F5F6F8] dark:bg-white/[0.08]'
                              : 'hover:bg-[#F9FAFB] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-gray-900 dark:text-white">
                              <span className="truncate">{result.client_name}</span>
                              {doc && (
                                <span className="text-xs font-normal text-gray-500 dark:text-white/50">
                                  · {doc}
                                </span>
                              )}
                              {result.client_status === 'cancelled' && (
                                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600 dark:bg-red-950/40 dark:text-red-400">
                                  Cancelado
                                </span>
                              )}
                            </div>

                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-gray-500 dark:text-white/45">
                              <span>Cliente #{result.client_id}</span>
                              {result.contract_id != null && (
                                <span>· Contrato #{result.contract_id}</span>
                              )}
                              {login && (
                                <span className="inline-flex items-center gap-1 font-medium text-gray-700 dark:text-white/75">
                                  <span
                                    className="inline-block h-1.5 w-1.5 rounded-full"
                                    style={{ backgroundColor: dotColor }}
                                  />
                                  {login}
                                </span>
                              )}
                            </div>

                            {address && (
                              <div className="mt-0.5 truncate text-[10px] text-gray-400 dark:text-white/35">
                                {address}
                              </div>
                            )}
                          </div>

                          <IoArrowForwardOutline
                            size={15}
                            className={`flex-shrink-0 transition-opacity ${
                              selected ? 'text-primary-ink opacity-100' : 'text-gray-300 opacity-0'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}

                {query.trim().length >= 2 && !loading && results.length === 0 && (
                  <div className="px-3 py-3 text-xs text-gray-400 dark:text-white/40">
                    Nenhum cliente ou contrato encontrado para &quot;{query}&quot;.
                  </div>
                )}

                {filteredActions.length > 0 && (
                  <div>
                    <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-white/40">
                      {query.trim() ? 'Atalhos do Sistema' : 'Acesso Rápido'}
                    </div>
                    {filteredActions.map((action, i) => {
                      const idx = results.length + i;
                      const selected = activeIndex === idx;
                      return (
                        <button
                          key={action.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => navigateToIndex(idx)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                            selected
                              ? 'bg-[#F5F6F8] dark:bg-white/[0.08]'
                              : 'hover:bg-[#F9FAFB] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-black/[0.06] bg-white text-gray-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/80">
                            {action.icon}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-semibold text-gray-900 dark:text-white">
                              {action.label}
                            </div>
                            <div className="truncate text-[11px] text-gray-500 dark:text-white/45">
                              {action.subtitle}
                            </div>
                          </div>
                          <IoArrowForwardOutline
                            size={14}
                            className={`flex-shrink-0 ${
                              selected ? 'text-primary-ink opacity-100' : 'opacity-0'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Rodapé da paleta */}
              <div className="flex items-center justify-between border-t border-black/[0.06] bg-[#F9FAFB] px-4 py-2 text-[11px] text-gray-400 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/40">
                <span>Use ↑↓ para navegar e Enter para abrir</span>
                <span>{isMac ? '⌘K' : 'Ctrl+K'}</span>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
