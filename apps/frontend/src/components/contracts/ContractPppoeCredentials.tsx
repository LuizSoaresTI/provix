'use client';

import { useState } from 'react';
import { updatePppoeCredentials } from '@/lib/isp-api';
import { normalizePppoeCredential } from '@/lib/normalize-pppoe';
import PppoeLoginConflictAlert, {
  pppoeConflictMessage,
  usePppoeLoginCheck,
} from '@/components/contracts/PppoeLoginConflictAlert';

type Props = {
  contractId: string;
  username: string;
  password?: string | null;
  onUpdated: () => void;
};

export default function ContractPppoeCredentials({
  contractId,
  username,
  password,
  onUpdated,
}: Props) {
  const [loginModal, setLoginModal] = useState(false);
  const [passwordModal, setPasswordModal] = useState(false);
  const [newLogin, setNewLogin] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const pppoeConflict = usePppoeLoginCheck(loginModal ? newLogin : '', contractId);

  const handleChangeLogin = async () => {
    const login = normalizePppoeCredential(newLogin).trim();
    if (!login) {
      alert('Informe o novo login');
      return;
    }
    if (pppoeConflict) {
      alert(pppoeConflictMessage(pppoeConflict));
      return;
    }
    if (!confirm('O cliente sera desconectado e precisara reconectar com o novo login. Confirma?')) return;
    setLoading(true);
    try {
      const r = await updatePppoeCredentials(contractId, { pppoe_username: login });
      if (r.data.mikrotikWarning) {
        alert(`Credenciais atualizadas. Aviso Mikrotik: ${r.data.mikrotikWarning}`);
      } else {
        alert(r.data.message || 'Login PPPoE alterado com sucesso');
      }
      setLoginModal(false);
      setNewLogin('');
      onUpdated();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao alterar login');
    }
    setLoading(false);
  };

  const handleChangePassword = async () => {
    const password = normalizePppoeCredential(newPassword).trim();
    if (!password) {
      alert('Informe a nova senha');
      return;
    }
    if (!confirm('O cliente sera desconectado e precisara reconectar com a nova senha. Confirma?')) return;
    setLoading(true);
    try {
      const r = await updatePppoeCredentials(contractId, { pppoe_password: password });
      if (r.data.mikrotikWarning) {
        alert(`Credenciais atualizadas. Aviso Mikrotik: ${r.data.mikrotikWarning}`);
      } else {
        alert(r.data.message || 'Senha PPPoE alterada com sucesso');
      }
      setPasswordModal(false);
      setNewPassword('');
      onUpdated();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao alterar senha');
    }
    setLoading(false);
  };

  const btnClass =
    'rounded-lg border border-black/[0.08] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-gray-700 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/[0.08]';

  return (
    <>
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        <div>
          <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
            Login PPPoE
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[13px] font-semibold lowercase text-gray-900 dark:text-white">
              {username || '—'}
            </span>
            {username && (
              <button type="button" onClick={() => setLoginModal(true)} className={btnClass}>
                Alterar Login
              </button>
            )}
          </div>
        </div>
        <div>
          <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
            Senha PPPoE
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[13px] font-semibold text-gray-900 dark:text-white">
              {password || '—'}
            </span>
            {username && (
              <button type="button" onClick={() => setPasswordModal(true)} className={btnClass}>
                Alterar Senha
              </button>
            )}
          </div>
        </div>
      </div>

      {loginModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-md w-full border border-gray-200 dark:border-gray-800 shadow-xl">
            <h3 className="text-lg font-semibold mb-1">Alterar Login PPPoE</h3>
            <p className="text-sm text-gray-500 mb-4">Login atual: <span className="font-mono lowercase">{username}</span></p>
            <label className="block text-sm font-medium mb-1">Novo login</label>
            <input
              value={newLogin}
              onChange={(e) => setNewLogin(normalizePppoeCredential(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-mono lowercase"
              autoFocus
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
            <PppoeLoginConflictAlert conflict={pppoeConflict} />
            <p className="text-xs text-gray-500 mb-2 mt-2">Somente letras minusculas.</p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mb-4">
              ATENCAO: O cliente sera desconectado e precisara reconectar com o novo login.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLoginModal(false)} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">Cancelar</button>
              <button type="button" onClick={handleChangeLogin} disabled={loading || !!pppoeConflict} className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm disabled:opacity-50">
                {loading ? 'Alterando...' : 'Alterar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {passwordModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-md w-full border border-gray-200 dark:border-gray-800 shadow-xl">
            <h3 className="text-lg font-semibold mb-1">Alterar Senha PPPoE</h3>
            <p className="text-sm text-gray-500 mb-4">Usuario: <span className="font-mono lowercase">{username}</span></p>
            <label className="block text-sm font-medium mb-1">Nova senha</label>
            <input
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(normalizePppoeCredential(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm mb-4 font-mono lowercase"
              autoFocus
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
            <p className="text-xs text-gray-500 mb-2">Somente letras minusculas.</p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mb-4">
              ATENCAO: O cliente sera desconectado e precisara reconectar com a nova senha.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPasswordModal(false)} className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">Cancelar</button>
              <button type="button" onClick={handleChangePassword} disabled={loading} className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm disabled:opacity-50">
                {loading ? 'Alterando...' : 'Alterar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
