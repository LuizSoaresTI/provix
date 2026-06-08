'use client';

type Props = {
  username?: string | null;
  password?: string | null;
  planName?: string | null;
  onClose: () => void;
};

export default function PortalWifiModal({ username, password, planName, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h3 className="text-base font-semibold text-[#111827]">Meu WiFi / PPPoE</h3>
        {planName && (
          <p className="mt-1 text-sm text-gray-500">Plano: {planName}</p>
        )}

        <div className="mt-4 space-y-3">
          <div>
            <span className="text-xs text-gray-500">Login PPPoE</span>
            <div className="mt-1 rounded-lg bg-gray-50 px-3 py-2 font-mono text-sm">
              {username || '-'}
            </div>
          </div>
          <div>
            <span className="text-xs text-gray-500">Senha PPPoE</span>
            <div className="mt-1 rounded-lg bg-gray-50 px-3 py-2 font-mono text-sm">
              {password || '-'}
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs text-gray-500">
          Use estes dados para configurar seu roteador ou ONU em modo bridge.
        </p>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-lg border border-gray-200 py-2.5 text-sm font-medium text-gray-700"
        >
          Fechar
        </button>
      </div>
    </div>
  );
}
