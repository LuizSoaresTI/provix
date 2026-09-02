'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react';
import { removeToken } from '@/lib/auth';
import { totpErrorMessage, type TotpSetupResponse } from '@/lib/super-admin-2fa-api';
import BackupCodesGate from '@/components/super-admin/BackupCodesGate';

type View = 'status' | 'setup' | 'disable' | 'regenerate';

const inp =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm tracking-widest text-gray-900 outline-none focus:ring-2 focus:ring-[#DC2626] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100';

export type TotpManageApi = {
  getStatus: () => Promise<{ data: { enabled: boolean } }>;
  setup: () => Promise<{ data: TotpSetupResponse }>;
  activate: (code: string) => Promise<{ data: { enabled: boolean; backup_codes: string[] } }>;
  disable: (code: string) => Promise<unknown>;
  regenerate: (code: string) => Promise<{ data: { backup_codes: string[] } }>;
};

type Props = {
  api: TotpManageApi;
  inactiveHint: string;
  treatStatusNotFoundAsUnavailable?: boolean;
};

function isNotFound(error: unknown): boolean {
  return (error as { response?: { status?: number } }).response?.status === 404;
}

export default function TotpManagePanel({
  api,
  inactiveHint,
  treatStatusNotFoundAsUnavailable = false,
}: Props) {
  const router = useRouter();
  const [view, setView] = useState<View>('status');
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<TotpSetupResponse | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [backupKind, setBackupKind] = useState<'activate' | 'regenerate'>('activate');

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    setUnavailable(false);
    try {
      const { data } = await api.getStatus();
      setEnabled(Boolean(data?.enabled));
      setView('status');
    } catch (err) {
      if (treatStatusNotFoundAsUnavailable && isNotFound(err)) {
        setUnavailable(true);
        setError('');
      } else {
        setError(totpErrorMessage(err, 'Nao foi possivel carregar o status do 2FA.'));
      }
    } finally {
      setLoading(false);
    }
  }, [api, treatStatusNotFoundAsUnavailable]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const finishAndRelogin = () => {
    removeToken();
    router.push('/login');
  };

  const handleSetup = async () => {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.setup();
      setSetup(data);
      setCode('');
      setView('setup');
    } catch (err) {
      setError(totpErrorMessage(err, 'Nao foi possivel iniciar o 2FA.'));
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await api.activate(code.trim());
      setBackupKind('activate');
      setBackupCodes(data.backup_codes || []);
      setSetup(null);
      setCode('');
    } catch (err) {
      setError(totpErrorMessage(err, 'Codigo invalido.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.disable(code.trim());
      finishAndRelogin();
    } catch (err) {
      setError(totpErrorMessage(err, 'Codigo invalido.'));
      setBusy(false);
    }
  };

  const handleRegenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await api.regenerate(code.trim());
      setBackupKind('regenerate');
      setBackupCodes(data.backup_codes || []);
      setCode('');
      setView('status');
    } catch (err) {
      setError(totpErrorMessage(err, 'Codigo invalido.'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (unavailable) {
    return (
      <div className="max-w-xl rounded-2xl border border-gray-200 p-5 dark:border-gray-800">
        <div className="flex items-center gap-2">
          <ShieldOff className="h-5 w-5 text-gray-400" />
          <h2 className="text-lg font-semibold">2FA ainda nao disponivel</h2>
        </div>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          A autenticacao de dois fatores ainda nao foi liberada para este
          provedor. Quando estiver disponivel, voce podera ativa-la nesta tela.
        </p>
      </div>
    );
  }

  return (
    <>
      {backupCodes && (
        <BackupCodesGate
          codes={backupCodes}
          title={
            backupKind === 'activate'
              ? '2FA ativado — salve os codigos de backup'
              : 'Novos codigos de backup'
          }
          confirmLabel={
            backupKind === 'activate'
              ? 'Ja salvei — entrar novamente'
              : 'Ja salvei — continuar'
          }
          onConfirm={() => {
            if (backupKind === 'activate') {
              finishAndRelogin();
              return;
            }
            setBackupCodes(null);
            loadStatus();
          }}
        />
      )}

      <div className="max-w-xl">
        {error && (
          <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-[#DC2626] dark:bg-red-950/30">
            {error}
          </p>
        )}

        {view === 'status' && (
          <div className="space-y-4 rounded-2xl border border-gray-200 p-5 dark:border-gray-800">
            <div className="flex items-center gap-2">
              {enabled ? (
                <ShieldCheck className="h-5 w-5 text-green-500" />
              ) : (
                <ShieldOff className="h-5 w-5 text-gray-400" />
              )}
              <h2 className="text-lg font-semibold">
                {enabled ? '2FA ativo' : '2FA desativado'}
              </h2>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {enabled
                ? 'O login desta conta exige um codigo do autenticador ou um codigo de backup.'
                : inactiveHint}
            </p>
            {enabled ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-neutral"
                  onClick={() => {
                    setCode('');
                    setError('');
                    setView('regenerate');
                  }}
                >
                  Gerar novos codigos de backup
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white"
                  onClick={() => {
                    setCode('');
                    setError('');
                    setView('disable');
                  }}
                >
                  Desativar 2FA
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={handleSetup}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Ativar 2FA
              </button>
            )}
          </div>
        )}

        {view === 'setup' && setup && (
          <form onSubmit={handleActivate} className="space-y-4 rounded-2xl border border-gray-200 p-5 dark:border-gray-800">
            <h2 className="text-lg font-semibold">Configurar autenticador</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Escaneie o QR no app autenticador. Se nao conseguir escanear, use o
              codigo manual.
            </p>
            <div className="flex justify-center rounded-xl bg-white p-4">
              <img
                src={setup.qr_code_data_uri}
                alt="QR code para configurar o autenticador"
                width={192}
                height={192}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Codigo manual</label>
              <p className="break-all rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-sm dark:border-gray-700 dark:bg-gray-900">
                {setup.secret_manual_entry}
              </p>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Codigo de 6 digitos</label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                minLength={6}
                maxLength={16}
                required
                className={inp}
                placeholder="000000"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  setSetup(null);
                  setCode('');
                  setView('status');
                }}
              >
                Cancelar
              </button>
              <button type="submit" disabled={busy} className="btn-primary disabled:opacity-50">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Confirmar e ativar
              </button>
            </div>
          </form>
        )}

        {view === 'disable' && (
          <form onSubmit={handleDisable} className="space-y-4 rounded-2xl border border-gray-200 p-5 dark:border-gray-800">
            <h2 className="text-lg font-semibold">Desativar 2FA</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Informe o codigo do autenticador ou um codigo de backup. A sessao
              atual sera encerrada.
            </p>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code"
              minLength={6}
              maxLength={16}
              required
              className={inp}
              placeholder="Codigo TOTP ou backup"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  setCode('');
                  setView('status');
                }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Confirmar desativacao
              </button>
            </div>
          </form>
        )}

        {view === 'regenerate' && (
          <form onSubmit={handleRegenerate} className="space-y-4 rounded-2xl border border-gray-200 p-5 dark:border-gray-800">
            <h2 className="text-lg font-semibold">Novos codigos de backup</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Informe o codigo do autenticador (nao aceita backup). Os codigos
              anteriores deixam de valer.
            </p>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              minLength={6}
              maxLength={16}
              required
              className={inp}
              placeholder="000000"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  setCode('');
                  setView('status');
                }}
              >
                Cancelar
              </button>
              <button type="submit" disabled={busy} className="btn-primary disabled:opacity-50">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Gerar novos codigos
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
