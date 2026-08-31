import {
  User,
  FileText,
  Package,
  DollarSign,
  Activity,
  AlertCircle,
  Paperclip,
  StickyNote,
  History,
} from 'lucide-react';
import type { TabItem } from '@/components/ui/TabBar';
import { hasModulePermission, type UserPermissions } from '@/lib/permissions';

export const CLIENT_FICHA_TABS: TabItem[] = [
  { id: 'dados', label: 'Dados', icon: User },
  { id: 'contratos', label: 'Contratos', icon: FileText },
  { id: 'equipamentos', label: 'Equipamentos', icon: Package },
  { id: 'financeiro', label: 'Titulos', icon: DollarSign },
  { id: 'trafego', label: 'Extrato de Trafego', icon: Activity },
  { id: 'ocorrencias', label: 'Ocorrencias', icon: AlertCircle },
  { id: 'documentos', label: 'Documentos', icon: Paperclip },
  { id: 'anotacoes', label: 'Anotacoes', icon: StickyNote },
  { id: 'historico', label: 'Historico', icon: History },
];

export function isClientFichaTabId(id: string) {
  return CLIENT_FICHA_TABS.some((tab) => tab.id === id);
}

export function clientFichaTabAllowed(
  tabId: string,
  permissions: UserPermissions | undefined,
): boolean {
  switch (tabId) {
    case 'dados':
      return hasModulePermission(permissions, 'clients', 'view');
    case 'contratos':
      return hasModulePermission(permissions, 'contracts', 'view');
    case 'equipamentos':
      return hasModulePermission(permissions, 'stock', 'view');
    case 'financeiro':
      return hasModulePermission(permissions, 'financial', 'view');
    case 'trafego':
      return hasModulePermission(permissions, 'network', 'view');
    case 'ocorrencias':
      return hasModulePermission(permissions, 'service_orders', 'view');
    case 'documentos':
    case 'anotacoes':
    case 'historico':
      return hasModulePermission(permissions, 'clients', 'view');
    default:
      return false;
  }
}

export function visibleClientFichaTabs(permissions: UserPermissions | undefined): TabItem[] {
  return CLIENT_FICHA_TABS.filter((tab) => clientFichaTabAllowed(tab.id, permissions));
}

export function defaultClientFichaTab(permissions: UserPermissions | undefined): string {
  return visibleClientFichaTabs(permissions)[0]?.id || 'dados';
}

export function resolveClientFichaTab(
  tabFromUrl: string,
  permissions: UserPermissions | undefined,
): string {
  const next = isClientFichaTabId(tabFromUrl) ? tabFromUrl : defaultClientFichaTab(permissions);
  return visibleClientFichaTabs(permissions).some((tab) => tab.id === next)
    ? next
    : defaultClientFichaTab(permissions);
}

export function clientFichaPath(clientId: string | number, tabId: string) {
  if (!tabId || tabId === 'dados') return `/clientes/${clientId}`;
  return `/clientes/${clientId}?tab=${encodeURIComponent(tabId)}`;
}
