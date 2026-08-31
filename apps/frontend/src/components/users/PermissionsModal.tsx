'use client';

import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { getUserPermissions, updatePermissions } from '@/lib/users-api';
import UserRoleBadge from './UserRoleBadge';
import { isFlagTrue } from '@/lib/permissions';

function isBoolModuleOn(val: unknown): boolean {
  if (isFlagTrue(val)) return true;
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return isFlagTrue((val as Record<string, unknown>).view);
  }
  return false;
}

const MODULES = [
  { key: 'dashboard', label: 'Dashboard', type: 'bool' as const },
  { key: 'clients', label: 'Clientes', type: 'crud' as const },
  { key: 'contracts', label: 'Contratos', type: 'crud' as const },
  { key: 'service_orders', label: 'Ordens de Serviço', type: 'crud' as const },
  { key: 'financial', label: 'Financeiro', type: 'crud' as const },
  { key: 'network', label: 'Rede', type: 'crud' as const },
  { key: 'stock', label: 'Estoque', type: 'crud' as const },
  { key: 'reports', label: 'Relatórios', type: 'bool' as const },
  { key: 'settings', label: 'Configurações', type: 'settings' as const },
];

type Props = {
  open: boolean;
  user: Record<string, unknown> | null;
  onClose: () => void;
  onSaved: () => void;
};

export default function PermissionsModal({ open, user, onClose, onSaved }: Props) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [perms, setPerms] = useState<Record<string, unknown>>({});

  useEffect(() => {
    if (!open || !user?.id) return;
    setLoading(true);
    getUserPermissions(String(user.id))
      .then((r) => setPerms(r.data))
      .catch(() => alert('Erro ao carregar permissões'))
      .finally(() => setLoading(false));
  }, [open, user]);

  const setCrud = (module: string, field: string, value: boolean) => {
    setPerms((p) => ({
      ...p,
      [module]: { ...((p[module] as Record<string, boolean>) || {}), [field]: value },
    }));
  };

  const handleSave = async () => {
    if (!user?.id) return;
    setSaving(true);
    try {
      await updatePermissions(String(user.id), perms);
      onSaved();
      onClose();
    } catch {
      alert('Erro ao salvar permissões');
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async () => {
    if (!user?.id || !confirm('Restaurar permissões padrão do perfil?')) return;
    setSaving(true);
    try {
      await updatePermissions(String(user.id), null);
      onSaved();
      onClose();
    } catch {
      alert('Erro ao restaurar permissões');
    } finally {
      setSaving(false);
    }
  };

  if (!open || !user) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-gray-800">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
          <div>
            <h2 className="text-lg font-semibold">Permissões — {String(user.name)}</h2>
            <p className="text-sm text-gray-500 mt-1 flex items-center gap-2">
              Perfil base: <UserRoleBadge role={String(user.role)} />
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={20} />
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="animate-spin text-primary" />
          </div>
        ) : (
          <div className="p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-200 dark:border-gray-800">
                    <th className="py-2 pr-4">Módulo</th>
                    <th className="py-2 px-2 text-center">Visualizar</th>
                    <th className="py-2 px-2 text-center">Criar</th>
                    <th className="py-2 px-2 text-center">Editar</th>
                    <th className="py-2 px-2 text-center">Excluir</th>
                  </tr>
                </thead>
                <tbody>
                  {MODULES.map((mod) => {
                    const val = perms[mod.key];
                    if (mod.type === 'bool') {
                      return (
                        <tr key={mod.key} className="border-b border-gray-100 dark:border-gray-900">
                          <td className="py-3 pr-4 font-medium">{mod.label}</td>
                          <td colSpan={4} className="py-3 text-center">
                            <input
                              type="checkbox"
                              checked={isBoolModuleOn(val)}
                              onChange={(e) => setPerms((p) => ({ ...p, [mod.key]: e.target.checked }))}
                            />
                          </td>
                        </tr>
                      );
                    }
                    if (mod.type === 'settings') {
                      const s = (val as Record<string, boolean>) || {};
                      return (
                        <tr key={mod.key} className="border-b border-gray-100 dark:border-gray-900">
                          <td className="py-3 pr-4 font-medium">{mod.label}</td>
                          <td className="py-3 text-center">
                            <input
                              type="checkbox"
                              checked={!!s.view}
                              onChange={(e) => setCrud('settings', 'view', e.target.checked)}
                            />
                          </td>
                          <td colSpan={2} className="py-3 text-center text-xs text-gray-500">
                            gerenciar usuários
                          </td>
                          <td className="py-3 text-center">
                            <input
                              type="checkbox"
                              checked={!!s.users}
                              onChange={(e) => setCrud('settings', 'users', e.target.checked)}
                            />
                          </td>
                        </tr>
                      );
                    }
                    const c = (val as Record<string, boolean>) || {};
                    return (
                      <tr key={mod.key} className="border-b border-gray-100 dark:border-gray-900">
                        <td className="py-3 pr-4 font-medium">{mod.label}</td>
                        {(['view', 'create', 'edit', 'delete'] as const).map((f) => (
                          <td key={f} className="py-3 text-center">
                            <input
                              type="checkbox"
                              checked={!!c[f]}
                              onChange={(e) => setCrud(mod.key, f, e.target.checked)}
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-gray-500 mt-4">
              As caixas definem o acesso real do usuario. Desmarcar remove o acesso,
              mesmo que o perfil base permita. A alteracao vale na hora, sem o tecnico
              precisar sair e entrar de novo.
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={handleRestore}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-sm"
              >
                Restaurar Padrão
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-medium flex items-center gap-2"
              >
                {saving && <Loader2 size={16} className="animate-spin" />}
                Salvar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
