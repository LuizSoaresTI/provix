'use client';

import { useEffect, useState } from 'react';
import { IoKeyOutline, IoSyncOutline } from 'react-icons/io5';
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
      alert('Senha deve ter no mínimo 6 caracteres');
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
    <div className="rounded-[20px] border border-black/[0.06] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
      <h3 className="mb-4 flex items-center gap-2 text-[14px] font-bold text-gray-900 dark:text-white">
        <IoKeyOutline size={16} className="text-gray-700 dark:text-white/80" />
        <span>Senha da Central do Cliente</span>
      </h3>

      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-8">
          <div>
            <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
              Usuário
            </span>
            <span className="mt-0.5 block font-mono text-[13px] font-bold text-gray-900 dark:text-white">
              {cpf || '—'}
            </span>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
              Senha
            </span>
            <span className="mt-0.5 block font-mono text-[13px] font-medium text-gray-500 dark:text-white/60">
              {shownPassword || '— (Não cadastrada)'}
            </span>
          </div>
        </div>

        <div className="flex w-full max-w-md items-center gap-2">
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
            placeholder="Digite a nova senha"
            className="min-w-0 flex-1 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs text-gray-900 placeholder:text-gray-400 outline-none transition-colors focus:border-black/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
          />
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!ready || loading}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#111215] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215] dark:hover:bg-gray-200"
          >
            {loading ? <IoSyncOutline size={13} className="animate-spin" /> : 'Definir Senha'}
          </button>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-gray-400 dark:text-white/45">
        Mínimo 6 caracteres. Senha que o cliente usará para acessar a central junto com o CPF/CNPJ.
        Vale para todos os contratos ativos deste cliente.
      </p>
    </div>
  );
}
