'use client';

import { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, X } from 'lucide-react';
import { createUser, updateUser } from '@/lib/users-api';

const ROLES = [
  { value: 'admin', label: 'Admin' },
  { value: 'attendant', label: 'Atendente' },
  { value: 'technician', label: 'Técnico' },
  { value: 'financial', label: 'Financeiro' },
];

const ROLE_PREVIEW: Record<string, string> = {
  admin: 'Acesso total ao sistema',
  attendant: 'Clientes, contratos e ordens de serviço',
  technician: 'OS e rede (visualização de clientes)',
  financial: 'Financeiro e relatórios',
};

function suggestLogin(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join('.');
}

type Props = {
  open: boolean;
  user?: Record<string, unknown> | null;
  onClose: () => void;
  onSaved: () => void;
};

export default function UserFormModal({ open, user, onClose, onSaved }: Props) {
  const isEdit = !!user;
  const [saving, setSaving] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [form, setForm] = useState({
    name: '',
    cpf: '',
    email: '',
    phone: '',
    zip_code: '',
    address: '',
    address_number: '',
    neighborhood: '',
    city: '',
    state: '',
    role: 'attendant',
    job_title: '',
    login: '',
    password: '',
  });

  useEffect(() => {
    if (!open) return;
    if (user) {
      setForm({
        name: String(user.name || ''),
        cpf: String(user.cpf || ''),
        email: String(user.email || ''),
        phone: String(user.phone || ''),
        zip_code: String(user.zip_code || ''),
        address: String(user.address || ''),
        address_number: String(user.address_number || ''),
        neighborhood: String(user.neighborhood || ''),
        city: String(user.city || ''),
        state: String(user.state || ''),
        role: String(user.role || 'attendant'),
        job_title: String(user.job_title || ''),
        login: String(user.login || ''),
        password: '',
      });
    } else {
      setForm({
        name: '',
        cpf: '',
        email: '',
        phone: '',
        zip_code: '',
        address: '',
        address_number: '',
        neighborhood: '',
        city: '',
        state: '',
        role: 'attendant',
        job_title: '',
        login: '',
        password: '',
      });
    }
  }, [open, user]);

  const handleNameChange = (name: string) => {
    setForm((f) => ({
      ...f,
      name,
      login: !isEdit && (!f.login || f.login === suggestLogin(f.name)) ? suggestLogin(name) : f.login,
    }));
  };

  const handleCep = async () => {
    const cep = form.zip_code.replace(/\D/g, '');
    if (cep.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const data = await res.json();
      if (!data.erro) {
        setForm((f) => ({
          ...f,
          address: data.logradouro || f.address,
          neighborhood: data.bairro || f.neighborhood,
          city: data.localidade || f.city,
          state: data.uf || f.state,
        }));
      }
    } catch {
      /* ignore */
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { ...form };
      if (isEdit && !payload.password) delete payload.password;
      if (isEdit) {
        await updateUser(String(user!.id), payload);
      } else {
        await createUser(payload);
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Erro ao salvar usuário';
      alert(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const inp =
    'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-gray-800">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
          <h2 className="text-lg font-semibold">{isEdit ? 'Editar Usuário' : 'Novo Usuário'}</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-5">
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase mb-3">Dados pessoais</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Nome completo *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">CPF</label>
                <input value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })} className={inp} />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">E-mail *</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Telefone</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inp} />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase mb-3">Endereço</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">CEP</label>
                <input
                  value={form.zip_code}
                  onChange={(e) => setForm({ ...form, zip_code: e.target.value })}
                  onBlur={handleCep}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Endereço</label>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inp} />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Número</label>
                <input
                  value={form.address_number}
                  onChange={(e) => setForm({ ...form, address_number: e.target.value })}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Bairro</label>
                <input
                  value={form.neighborhood}
                  onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Cidade</label>
                <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inp} />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Estado</label>
                <input
                  maxLength={2}
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })}
                  className={inp}
                />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase mb-3">Acesso ao sistema</p>
            <div className="flex flex-wrap gap-2 mb-3">
              {ROLES.map((r) => (
                <label key={r.value} className="flex items-center gap-1.5 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="role"
                    value={r.value}
                    checked={form.role === r.value}
                    onChange={() => setForm({ ...form, role: r.value })}
                  />
                  {r.label}
                </label>
              ))}
            </div>
            <p className="text-xs text-gray-500 mb-3">{ROLE_PREVIEW[form.role]}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Cargo / Função</label>
                <input
                  value={form.job_title}
                  onChange={(e) => setForm({ ...form, job_title: e.target.value })}
                  placeholder="Ex: Técnico de Campo"
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Login *</label>
                <input
                  required
                  value={form.login}
                  onChange={(e) => setForm({ ...form, login: e.target.value })}
                  className={inp}
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">
                  Senha {isEdit ? '(deixe em branco para não alterar)' : '*'}
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    name="user-password"
                    autoComplete="new-password"
                    required={!isEdit}
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className={`${inp} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                  >
                    {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-medium flex items-center gap-2"
            >
              {saving && <Loader2 size={16} className="animate-spin" />}
              Salvar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
