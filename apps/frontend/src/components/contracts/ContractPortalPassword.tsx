'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { setContractPortalPassword } from '@/lib/portal-api';

type Props = {
  contractId: number | string;
  cpf?: string | null;
  portalPassword?: string | null;
};

export default function ContractPortalPassword({ contractId, cpf, portalPassword }: Props) {
  const [password, setPassword] = useState('');
  const [shownPassword, setShownPassword] = useState(portalPassword || '');
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [editable, setEditable] = useState(false);

  useEffect(() => {
    setShownPassword(portalPassword || '');
  }, [portalPassword]);

  useEffect(() => {
    setReady(true);
  }, []);

  const handleSave = async () => {
    const value = password.trim();
    if (value.length < 6) {
      alert('Senha deve ter no minimo 6 caracteres');
      return;
    }
    setLoading(true);
    try {
      await setContractPortalPassword(contractId, value);
      alert('Senha da central definida com sucesso');
      setShownPassword(value);
      setPassword('');
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao definir senha');
    }
    setLoading(false);
  };

  return (
    <div className="md:col-span-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
      <span className="provix-label block mb-2">Senha da Central do Cliente</span>
      <div className="mb-3 flex flex-col items-start gap-1 text-sm">
        <p><span className="provix-label">Usuario:</span> <span className="font-mono">{cpf || '-'}</span></p>
        <p><span className="provix-label">Senha:</span> <span className="font-mono">{shownPassword || '-'}</span></p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="password"
          name="provix-central-access-code"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          data-case="preserve"
          readOnly={!editable}
          value={password}
          onFocus={() => setEditable(true)}
          onMouseDown={() => setEditable(true)}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSave();
            }
          }}
          placeholder="Minimo 6 caracteres"
          className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
        />
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!ready || loading}
          className="btn-primary shrink-0 disabled:opacity-50"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : 'Definir Senha'}
        </button>
      </div>
      <p className="mt-2 text-xs provix-label">
        Senha que o cliente usara para acessar a central junto com o CPF/CNPJ.
        Vale para todos os contratos ativos deste cliente.
      </p>
    </div>
  );
}
