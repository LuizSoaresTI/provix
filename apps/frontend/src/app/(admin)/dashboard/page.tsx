'use client';

import { useAuth } from '@/hooks/useAuth';
import SuperAdminDashboard from '@/components/dashboard/SuperAdminDashboard';
import ProviderDashboard from '@/components/dashboard/ProviderDashboard';

export default function DashboardPage() {
  const { isSuperAdmin } = useAuth();

  return isSuperAdmin ? <SuperAdminDashboard /> : <ProviderDashboard />;
}
