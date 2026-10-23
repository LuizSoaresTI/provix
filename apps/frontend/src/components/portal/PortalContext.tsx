'use client';

import { createContext, useContext } from 'react';

export type PortalContractBilling = {
  id: number;
  status: string;
  plan_name: string;
  pppoe_username?: string;
  plan_price?: number;
  pending_invoice: Record<string, any> | null;
  last_paid: Record<string, any> | null;
  connection_status?: string;
};

export type PortalDashboardData = {
  client: Record<string, any>;
  pending_invoice: Record<string, any> | null;
  last_paid: Record<string, any> | null;
  invoices: Record<string, any>[];
  contracts?: PortalContractBilling[];
  all_invoices?: Record<string, any>[];
  maintenances?: Array<{
    id: number;
    description: string;
    central_message: string;
    starts_at: string;
    ends_at: string;
    severity: number;
    status: number;
  }>;
};

type PortalContextValue = {
  slug: string;
  data: PortalDashboardData | null;
  loading: boolean;
  refresh: () => void;
};

export const PortalContext = createContext<PortalContextValue>({
  slug: '',
  data: null,
  loading: true,
  refresh: () => {},
});

export function usePortal() {
  return useContext(PortalContext);
}
