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

export function clientFichaPath(clientId: string | number, tabId: string) {
  if (!tabId || tabId === 'dados') return `/clientes/${clientId}`;
  return `/clientes/${clientId}?tab=${encodeURIComponent(tabId)}`;
}
