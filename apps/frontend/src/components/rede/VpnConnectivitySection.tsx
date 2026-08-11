'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, FileText, Loader2, RefreshCw, Shield } from 'lucide-react';
import { updateNas } from '@/lib/network-api';
import {
  createVpnPeer,
  getVpnScript,
  getVpnStatus,
  reissueVpnToken,
  VpnPeerStatus,
} from '@/lib/vpn-api';

interface VpnConnectivitySectionProps {
  nasId: string;
  providerSlug: string;
  connectionType?: string;
  vpnTunnelIp?: string | null;
  onUpdated: () => void;
}

function extractTokenFromDownloadUrl(url: string): string {
  const parts = url.split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

export function VpnConnectivitySection({
  nasId,
  providerSlug,
  connectionType,
  vpnTunnelIp,
  onUpdated,
}: VpnConnectivitySectionProps) {
  const vpnEnabled = connectionType === 'vpn';
  const apiBase = (process.env.NEXT_PUBLIC_API_URL || 'https://app.provixisp.com.br/api').replace(
    /\/$/,
    '',
  );

  const [toggleLoading, setToggleLoading] = useState(false);
  const [generateLoading, setGenerateLoading] = useState(false);
  const [reissueLoading, setReissueLoading] = useState(false);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [vpnStatus, setVpnStatus] = useState<VpnPeerStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [scriptContent, setScriptContent] = useState<string | null>(null);
  const [routerOsVersion, setRouterOsVersion] = useState<'6' | '7'>('6');
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!providerSlug || !nasId) return;
    setStatusLoading(true);
    try {
      const r = await getVpnStatus(providerSlug, nasId);
      setVpnStatus(r.data);
      if (r.data.routeros_version) {
        setRouterOsVersion(r.data.routeros_version);
      }
    } catch {
      setVpnStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, [providerSlug, nasId]);

  useEffect(() => {
    if (vpnEnabled) {
      loadStatus();
      const interval = setInterval(loadStatus, 30000);
      return () => clearInterval(interval);
    }
    setVpnStatus(null);
    setDownloadUrl(null);
    setScriptContent(null);
    return undefined;
  }, [vpnEnabled, loadStatus]);

  const handleToggle = async () => {
    setToggleLoading(true);
    setError(null);
    try {
      if (vpnEnabled) {
        await updateNas(nasId, { connectionType: 'direct', vpnTunnelIp: null });
        setDownloadUrl(null);
        setScriptContent(null);
      } else {
        await updateNas(nasId, { connectionType: 'vpn' });
      }
      onUpdated();
      if (!vpnEnabled) await loadStatus();
    } catch (e: unknown) {
      const msg =
        e && typeof e === 'object' && 'response' in e
          ? (e as { response?: { data?: { message?: string } } }).response?.data?.message
          : null;
      setError(msg || 'Erro ao atualizar modo de conexao');
    } finally {
      setToggleLoading(false);
    }
  };

  const applyDownloadUrl = (url: string) => {
    setDownloadUrl(url);
    setScriptContent(null);
  };

  const handleGenerate = async () => {
    setGenerateLoading(true);
    setError(null);
    try {
      const r = await createVpnPeer(providerSlug, nasId, routerOsVersion);
      applyDownloadUrl(r.data.downloadUrl);
      await loadStatus();
      onUpdated();
    } catch (e: unknown) {
      const msg =
        e && typeof e === 'object' && 'response' in e
          ? (e as { response?: { data?: { message?: string } } }).response?.data?.message
          : null;
      setError(msg || 'Erro ao gerar configuracao VPN');
    } finally {
      setGenerateLoading(false);
    }
  };

  const handleReissue = async () => {
    setReissueLoading(true);
    setError(null);
    try {
      const r = await reissueVpnToken(providerSlug, nasId);
      applyDownloadUrl(r.data.downloadUrl);
      await loadStatus();
    } catch (e: unknown) {
      const msg =
        e && typeof e === 'object' && 'response' in e
          ? (e as { response?: { data?: { message?: string } } }).response?.data?.message
          : null;
      setError(msg || 'Erro ao gerar novo token de instalacao');
    } finally {
      setReissueLoading(false);
    }
  };

  const handleRegenerate = async () => {
    const ok = window.confirm(
      'Isso revoga as chaves atuais e gera uma nova configuracao VPN. O Mikrotik precisara importar o novo script. Continuar?',
    );
    if (!ok) return;
    await handleGenerate();
  };

  const handleLoadScript = async () => {
    setScriptLoading(true);
    setError(null);
    try {
      const r = await getVpnScript(providerSlug, nasId);
      setScriptContent(typeof r.data === 'string' ? r.data : String(r.data));
    } catch (e: unknown) {
      const msg =
        e && typeof e === 'object' && 'response' in e
          ? (e as { response?: { data?: { message?: string } } }).response?.data?.message
          : null;
      setError(msg || 'Erro ao carregar script RouterOS');
    } finally {
      setScriptLoading(false);
    }
  };

  const handleDownloadScriptFile = async () => {
    setScriptLoading(true);
    setError(null);
    try {
      const r = await getVpnScript(providerSlug, nasId);
      const content = typeof r.data === 'string' ? r.data : String(r.data);
      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'provix-vpn.rsc';
      a.click();
      URL.revokeObjectURL(url);
      setScriptContent(content);
    } catch (e: unknown) {
      const msg =
        e && typeof e === 'object' && 'response' in e
          ? (e as { response?: { data?: { message?: string } } }).response?.data?.message
          : null;
      setError(msg || 'Erro ao baixar script');
    } finally {
      setScriptLoading(false);
    }
  };

  const provisioningToken = downloadUrl ? extractTokenFromDownloadUrl(downloadUrl) : '';
  const fetchCommand = provisioningToken
    ? `/tool fetch url="${apiBase}/vpn/provisioning/${provisioningToken}" dst-path=provix-vpn.rsc mode=https check-certificate=no`
    : '';
  const importCommand = '/import file-name=provix-vpn.rsc';

  const copyText = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setError('Nao foi possivel copiar para a area de transferencia');
    }
  };

  const hasPeer =
    vpnStatus?.peer_status === 'active' || vpnStatus?.peer_status === 'pending';

  const displayTunnelIp = vpnTunnelIp || vpnStatus?.tunnel_ip;

  const badge = (() => {
    if (!vpnEnabled) return null;
    if (statusLoading && !vpnStatus) {
      return (
        <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400">
          Carregando...
        </span>
      );
    }
    if (vpnStatus?.status === 'connected') {
      return (
        <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">
          Conectado
        </span>
      );
    }
    if (vpnStatus?.status === 'disconnected' && vpnStatus.peer_status === 'active') {
      return (
        <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">
          Desconectado
        </span>
      );
    }
    if (vpnStatus?.peer_status === 'pending' || !vpnStatus?.peer_status) {
      return (
        <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
          Pendente
        </span>
      );
    }
    return null;
  })();

  const handshakeLabel =
    vpnStatus?.last_handshake_at != null
      ? new Date(vpnStatus.last_handshake_at).toLocaleString('pt-BR')
      : null;

  const tokenExpiresLabel =
    vpnStatus?.token_expires_at != null
      ? new Date(vpnStatus.token_expires_at).toLocaleString('pt-BR')
      : null;

  return (
    <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="flex items-center gap-2">
          <Shield size={18} className="text-[#DC2626]" />
          <h3 className="font-semibold text-base">Conectividade VPN</h3>
        </div>
        {badge}
      </div>

      <div className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-800 px-4 py-3 mb-4">
        <div>
          <p className="text-sm font-medium">Mikrotik sem IP publico (usar VPN)</p>
          <p className="text-xs text-gray-500 mt-0.5">
            {vpnEnabled
              ? 'Conexao API via tunel WireGuard'
              : 'Conexao direta ao host cadastrado'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={vpnEnabled}
          disabled={toggleLoading}
          onClick={handleToggle}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
            vpnEnabled ? 'bg-[#DC2626]' : 'bg-gray-400'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
              vpnEnabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400 mb-3">{error}</p>
      )}

      {vpnEnabled && (
        <div className="space-y-4 text-sm">
          {displayTunnelIp && (
            <div className="flex justify-between text-xs">
              <span className="text-gray-500">IP do tunel</span>
              <span className="font-mono">{displayTunnelIp}</span>
            </div>
          )}

          {handshakeLabel && (
            <div className="flex justify-between text-xs">
              <span className="text-gray-500">Ultimo handshake</span>
              <span>{handshakeLabel}</span>
            </div>
          )}

          <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-2">
            <p className="text-xs font-medium text-gray-600 dark:text-gray-400">
              Versao do RouterOS no Mikrotik
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setRouterOsVersion('6')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                  routerOsVersion === '6'
                    ? 'bg-[#DC2626] border-[#DC2626] text-white'
                    : 'border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400'
                }`}
              >
                RouterOS 6.x (OpenVPN)
              </button>
              <button
                type="button"
                onClick={() => setRouterOsVersion('7')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                  routerOsVersion === '7'
                    ? 'bg-[#DC2626] border-[#DC2626] text-white'
                    : 'border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400'
                }`}
              >
                RouterOS 7.1+ (WireGuard)
              </button>
            </div>
            <p className="text-xs text-gray-500">
              {routerOsVersion === '6'
                ? 'RouterOS 6 nao possui WireGuard. O script usa cliente OpenVPN para o hub Provix.'
                : 'WireGuard nativo. Requer RouterOS 7.1 ou superior.'}
            </p>
          </div>

          {vpnStatus?.token_available && tokenExpiresLabel && !downloadUrl && (
            <p className="text-xs text-gray-500">
              Existe um token de instalacao valido ate {tokenExpiresLabel}. Gere um novo token
              abaixo para ver os comandos do Mikrotik.
            </p>
          )}

          {!hasPeer && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generateLoading}
              className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50"
            >
              {generateLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Shield size={14} />
              )}
              Gerar configuracao VPN
            </button>
          )}

          {hasPeer && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleReissue}
                disabled={reissueLoading}
                className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-lg text-sm font-medium disabled:opacity-50"
              >
                {reissueLoading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <RefreshCw size={14} />
                )}
                Gerar novo token de instalacao
              </button>

              <button
                type="button"
                onClick={handleLoadScript}
                disabled={scriptLoading}
                className="flex items-center gap-2 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 dark:hover:bg-[#1a1a1a] disabled:opacity-50"
              >
                {scriptLoading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <FileText size={14} />
                )}
                Ver script RouterOS
              </button>

              <button
                type="button"
                onClick={handleDownloadScriptFile}
                disabled={scriptLoading}
                className="flex items-center gap-2 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 dark:hover:bg-[#1a1a1a] disabled:opacity-50"
              >
                <FileText size={14} />
                Baixar provix-vpn.rsc
              </button>

              <button
                type="button"
                onClick={handleRegenerate}
                disabled={generateLoading}
                className="flex items-center gap-2 px-4 py-2 border border-[#DC2626] text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-sm font-medium disabled:opacity-50"
              >
                {generateLoading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Shield size={14} />
                )}
                Regenerar VPN (novas chaves)
              </button>
            </div>
          )}

          {downloadUrl && provisioningToken && (
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-4 space-y-3 bg-gray-50 dark:bg-[#0a0a0a]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  Execute os dois comandos no terminal do Mikrotik (Winbox ou SSH). O token e de
                  uso unico e expira em 1 hora. Nao abra a URL no navegador.
                </p>
                <button
                  type="button"
                  onClick={handleReissue}
                  disabled={reissueLoading}
                  className="shrink-0 text-xs text-[#DC2626] hover:text-[#F97316] font-medium disabled:opacity-50"
                >
                  {reissueLoading ? 'Gerando...' : 'Novo token'}
                </button>
              </div>

              <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded p-2">
                {routerOsVersion === '6'
                  ? 'Script OpenVPN para RouterOS 6. Apos importar, aguarde o cliente ovpn-provix conectar.'
                  : 'Script WireGuard para RouterOS 7.1+. Se aparecer "bad command name wireguard", atualize o RouterOS.'}
              </p>

              <div>
                <p className="text-xs text-gray-500 mb-1">Comando 1 — baixar no Mikrotik:</p>
                <div className="flex items-start gap-2">
                  <code className="flex-1 text-xs font-mono bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded p-2 break-all">
                    {fetchCommand}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(fetchCommand, 'fetch')}
                    className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-orange-50 dark:hover:bg-orange-900/20 text-gray-600 dark:text-gray-400"
                    title="Copiar"
                  >
                    <Copy size={14} />
                  </button>
                </div>
                {copiedField === 'fetch' && (
                  <span className="text-xs text-green-600 dark:text-green-400">Copiado</span>
                )}
              </div>

              <div>
                <p className="text-xs text-gray-500 mb-1">Comando 2 — importar:</p>
                <div className="flex items-start gap-2">
                  <code className="flex-1 text-xs font-mono bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded p-2">
                    {importCommand}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(importCommand, 'import')}
                    className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-orange-50 dark:hover:bg-orange-900/20 text-gray-600 dark:text-gray-400"
                    title="Copiar"
                  >
                    <Copy size={14} />
                  </button>
                </div>
                {copiedField === 'import' && (
                  <span className="text-xs text-green-600 dark:text-green-400">Copiado</span>
                )}
              </div>
            </div>
          )}

          {scriptContent && (
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-4 space-y-2 bg-gray-50 dark:bg-[#0a0a0a]">
              <div className="flex items-center justify-between">
                <p className="text-xs text-gray-500">Script RouterOS (copie ou envie ao Mikrotik)</p>
                <button
                  type="button"
                  onClick={() => copyText(scriptContent, 'script')}
                  className="text-xs text-[#DC2626] hover:text-[#F97316] font-medium"
                >
                  Copiar script
                </button>
              </div>
              <pre className="text-xs font-mono bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded p-2 overflow-x-auto whitespace-pre-wrap">
                {scriptContent}
              </pre>
              {copiedField === 'script' && (
                <span className="text-xs text-green-600 dark:text-green-400">Copiado</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
