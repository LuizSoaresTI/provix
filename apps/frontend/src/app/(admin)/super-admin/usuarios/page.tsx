'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Users } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/hooks/useAuth';
import {
  getSuperAdminUsers,
  totpErrorMessage,
  type SuperAdminUserRow,
} from '@/lib/super-admin-2fa-api';

function isEnabled(value: SuperAdminUserRow['totp_enabled']): boolean {
  return value === true || value === 1;
}

function isActive(value: SuperAdminUserRow['is_active']): boolean {
  return value === true || value === 1;
}

export default function SuperAdminUsuariosPage() {
  const { user, isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<SuperAdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await getSuperAdminUsers();
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(totpErrorMessage(err, 'Nao foi possivel carregar os usuarios.'));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [authLoading, isSuperAdmin, router]);

  useEffect(() => {
    if (isSuperAdmin) load();
  }, [isSuperAdmin, load]);

  if (authLoading || !isSuperAdmin) return null;

  return (
    <div>
      <PageHeader
        title="Usuarios"
        subtitle="Contas super_admin. Cada um configura o 2FA da propria conta."
      />

      {error && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-[#DC2626] dark:bg-red-950/30">
          {error}
        </p>
      )}

      <div className="provix-table-wrap">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
          </div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center">
            <Users className="mx-auto mb-3 h-10 w-10 text-gray-400" />
            <p className="text-sm provix-label">Nenhuma conta encontrada.</p>
          </div>
        ) : (
          <table className="provix-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Email</th>
                <th>Perfil</th>
                <th>Ativo</th>
                <th>2FA</th>
                <th>Acoes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const own = String(row.id) === String(user?.id);
                const totpOn = isEnabled(row.totp_enabled);
                return (
                  <tr key={row.id}>
                    <td className="font-medium">
                      {row.name}
                      {own ? (
                        <span className="ml-2 text-xs text-gray-500">(voce)</span>
                      ) : null}
                    </td>
                    <td>{row.email}</td>
                    <td>{row.role}</td>
                    <td>{isActive(row.is_active) ? 'Sim' : 'Nao'}</td>
                    <td>
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-medium ${
                          totpOn
                            ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                            : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
                        }`}
                      >
                        {totpOn ? '2FA ativo' : '2FA inativo'}
                      </span>
                    </td>
                    <td>
                      {own ? (
                        <Link href="/super-admin/minha-conta" className="btn-neutral text-xs">
                          Configurar 2FA
                        </Link>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
