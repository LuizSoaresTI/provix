'use client';

import { useCallback, useEffect, useState } from 'react';
import { MoreVertical, Plus, User } from 'lucide-react';
import { getUsers, getUser, toggleUserActive } from '@/lib/users-api';
import UserRoleBadge from '@/components/users/UserRoleBadge';
import UserFormModal from '@/components/users/UserFormModal';
import PermissionsModal from '@/components/users/PermissionsModal';

export default function UsuariosPage() {
  const [users, setUsers] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [permsOpen, setPermsOpen] = useState(false);
  const [editUser, setEditUser] = useState<Record<string, unknown> | null>(null);
  const [permsUser, setPermsUser] = useState<Record<string, unknown> | null>(null);

  const fetchUsers = useCallback(() => {
    setLoading(true);
    getUsers()
      .then((r) => setUsers(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const filtered = users.filter((u) => {
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      String(u.name).toLowerCase().includes(q) ||
      String(u.email).toLowerCase().includes(q) ||
      String(u.login || '').toLowerCase().includes(q);
    const matchRole = !roleFilter || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  const openEdit = async (id: string) => {
    try {
      const r = await getUser(id);
      setEditUser(r.data);
      setFormOpen(true);
    } catch {
      alert('Erro ao carregar usuário');
    }
    setMenuOpen(null);
  };

  const openPerms = (u: Record<string, unknown>) => {
    setPermsUser(u);
    setPermsOpen(true);
    setMenuOpen(null);
  };

  const handleToggle = async (id: string) => {
    setMenuOpen(null);
    try {
      await toggleUserActive(id);
      fetchUsers();
    } catch {
      alert('Erro ao alterar status');
    }
  };

  const inp =
    'px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Usuários do Sistema</h1>
        <button
          onClick={() => {
            setEditUser(null);
            setFormOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium"
        >
          <Plus size={16} />
          Novo Usuário
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <input
          placeholder="Buscar por nome, e-mail ou login..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${inp} flex-1`}
        />
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={inp}>
          <option value="">Todos os perfis</option>
          <option value="admin">Admin</option>
          <option value="attendant">Atendente</option>
          <option value="technician">Técnico</option>
          <option value="financial">Financeiro</option>
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 bg-gray-100 dark:bg-gray-800 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <User size={40} className="mx-auto mb-2 opacity-50" />
          <p>Nenhum usuário encontrado.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((u) => (
            <div
              key={String(u.id)}
              className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-4 flex items-center gap-4"
            >
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0"
                style={{ backgroundColor: '#DC2626' }}
              >
                {String(u.name)
                  .split(' ')
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold">{String(u.name)}</span>
                  <UserRoleBadge role={String(u.role)} />
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium ${
                      u.active
                        ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300'
                        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                    }`}
                  >
                    {u.active ? 'ativo' : 'inativo'}
                  </span>
                </div>
                <p className="text-sm text-gray-500 truncate">
                  {u.login ? `${u.login} · ` : ''}
                  {String(u.email)}
                  {u.phone ? ` · ${u.phone}` : ''}
                </p>
                {u.job_title ? (
                  <p className="text-xs text-gray-400 mt-0.5">{String(u.job_title)}</p>
                ) : null}
              </div>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen(menuOpen === String(u.id) ? null : String(u.id))}
                  className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <MoreVertical size={18} />
                </button>
                {menuOpen === String(u.id) && (
                  <div className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg z-10 py-1 text-sm">
                    <button
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800"
                      onClick={() => openEdit(String(u.id))}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800"
                      onClick={() => openPerms(u)}
                    >
                      Permissões
                    </button>
                    <button
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800 text-red-600"
                      onClick={() => handleToggle(String(u.id))}
                    >
                      {u.active ? 'Desativar' : 'Ativar'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <UserFormModal
        open={formOpen}
        user={editUser}
        onClose={() => {
          setFormOpen(false);
          setEditUser(null);
        }}
        onSaved={fetchUsers}
      />

      <PermissionsModal
        open={permsOpen}
        user={permsUser}
        onClose={() => {
          setPermsOpen(false);
          setPermsUser(null);
        }}
        onSaved={fetchUsers}
      />
    </div>
  );
}
