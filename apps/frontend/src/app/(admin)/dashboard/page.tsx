'use client';

import { useAuth } from '@/hooks/useAuth';
import SuperAdminDashboard from '@/components/dashboard/SuperAdminDashboard';
import ProviderDashboard from '@/components/dashboard/ProviderDashboard';

export default function DashboardPage() {
  const { isSuperAdmin, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return isSuperAdmin ? <SuperAdminDashboard /> : <ProviderDashboard />;
}
