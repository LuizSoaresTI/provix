import type { UserPermissions } from '@/lib/permissions';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role:
    | 'super_admin'
    | 'admin'
    | 'operator'
    | 'attendant'
    | 'technician'
    | 'financial'
    | 'support';
  permissions?: UserPermissions;
  provider?: {
    id: string;
    name: string;
    slug: string;
  };
}

export interface AuthResponse {
  access_token?: string;
  user?: AuthUser;
  requires_2fa?: boolean;
  pre_auth_token?: string;
}

export interface Provider {
  id: string;
  company_name: string;
  trade_name?: string;
  slug: string;
  cnpj?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  website?: string;
  db_schema: string;
  status: 'trial' | 'active' | 'suspended' | 'cancelled';
  trial_ends_at?: string;
  logo_url?: string;
  timezone: string;
  currency: string;
  saasPlan?: SaasPlan;
  created_at: string;
  updated_at: string;
}

export interface SaasPlan {
  id: string;
  name: string;
  slug: string;
  description?: string;
  price_monthly: number;
  price_yearly: number;
  max_clients: number;
  max_users: number;
  max_connections: number;
  features?: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface DashboardStats {
  total: number;
  active: number;
  trial: number;
  suspended: number;
}
