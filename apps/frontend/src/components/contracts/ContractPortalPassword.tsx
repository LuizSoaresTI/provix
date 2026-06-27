'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { setContractPortalPassword } from '@/lib/portal-api';

type Props = {
  contractId: number | string;
};

export default function ContractPortalPassword({ contractId }: Props) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (password.length < 6) {
      alert('Senha deve ter no minimo 6 caracteres');
      return;
    }
    setLoading(true);
    try {
      await setContractPortalPassword(contractId, password);
      alert('Senha da central definida com sucesso');
      setPassword('');
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao definir senha');
    }
    setLoading(false);
  };

  return (
    <div className="md:col-span-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
      <span className="provix-label block mb-2">Senha da Central do Cliente</span>
      <form
        onSubmit={handleSave}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
        autoComplete="off"
      >
        <input
          type="text"
          name="username"
          autoComplete="username"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          defaultValue=""
          readOnly
        />
        <input
          type="password"
          name="portal-password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Minimo 6 caracteres"
          className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
          minLength={6}
        />
        <button
          type="submit"
          disabled={loading}
          className="btn-primary shrink-0 disabled:opacity-50"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : 'Definir Senha'}
        </button>
      </form>
      <p className="mt-2 text-xs provix-label">
        Senha que o cliente usara para acessar a central junto com o CPF/CNPJ
      </p>
    </div>
  );
}
