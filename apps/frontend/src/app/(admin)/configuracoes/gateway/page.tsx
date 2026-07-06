'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CreditCard, MoreVertical } from 'lucide-react';
import api, { getAsaasConfig, getSicoobConfig } from '@/lib/api';
import { getUser } from '@/lib/auth';
import GatewayConfigModal from '@/components/gateways/GatewayConfigModal';

type GatewayId = 'efi' | 'asaas' | 'sicoob';

const GATEWAY_META: Record<
  GatewayId,
  { name: string; initials: string; subtitle: string; methods: string[]; color: string }
> = {
  efi: {
    name: 'Gerencianet Efi',
    initials: 'EF',
    subtitle: 'OAuth2 + certificado .p12',
    methods: ['PIX', 'Boleto'],
    color: '#DC2626',
  },
  asaas: {
    name: 'Asaas',
    initials: 'AS',
    subtitle: 'API Key no header access_token',
    methods: ['PIX', 'Boleto'],
    color: '#DC2626',
  },
  sicoob: {
    name: 'Sicoob',
    initials: 'SC',
    subtitle: 'PIX e Boleto via Sicoob Cooperativa',
    methods: ['PIX', 'Boleto'],
    color: '#006B3F',
  },
};

export default function GatewayPage() {
  const [efiConfig, setEfiConfig] = useState<Record<string, unknown> | null>(null);
  const [asaasConfig, setAsaasConfig] = useState<Record<string, unknown> | null>(null);
  const [sicoobConfig, setSicoobConfig] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [menuOpen, setMenuOpen] = useState<GatewayId | null>(null);
  const [configGateway, setConfigGateway] = useState<GatewayId | null>(null);

  const providerSlug = getUser()?.provider?.slug || 'seu-slug';
  const apiBase = process.env.NEXT_PUBLIC_API_URL || 'https://app.provixisp.com.br/api';

  const loadConfigs = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get('/isp/gateways/efi/config').catch(() => ({ data: null })),
      getAsaasConfig().catch(() => ({ data: null })),
      getSicoobConfig().catch(() => ({ data: null })),
    ])
      .then(([efiRes, asaasRes, sicoobRes]) => {
        setEfiConfig(efiRes.data);
        setAsaasConfig(asaasRes.data);
        setSicoobConfig(sicoobRes.data);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadConfigs();
  }, [loadConfigs]);

  const items = useMemo(
    () =>
      (['efi', 'asaas', 'sicoob'] as GatewayId[]).map((id) => {
        const config =
          id === 'efi' ? efiConfig : id === 'asaas' ? asaasConfig : sicoobConfig;
        const meta = GATEWAY_META[id];
        const configured = !!config;
        const sandbox = configured ? !!config.sandbox : null;

        let detail = 'Nao configurado';
        if (id === 'efi' && configured) {
          detail = `${sandbox ? 'Sandbox' : 'Producao'} · Client ID ${String(config.client_id || '').slice(0, 12)}...`;
        }
        if (id === 'asaas' && configured) {
          detail = `${sandbox ? 'Sandbox' : 'Producao'} · ${String(config.api_key_preview || 'API Key cadastrada')}`;
        }
        if (id === 'sicoob' && configured) {
          detail = `${sandbox ? 'Sandbox' : 'Producao'} · Coop. ${String(config.sicoob_numero_cooperativa || '')} · Conta ${String(config.sicoob_numero_conta || '')}`;
        }

        let webhook = '';
        if (id === 'efi') {
          webhook = `Webhook PIX · ${apiBase}/webhooks/efi/pix/${providerSlug} · Boleto · ${apiBase}/webhooks/efi/boleto/${providerSlug}`;
        } else if (id === 'asaas') {
          webhook = `Webhook · ${apiBase}/webhooks/asaas/${providerSlug}`;
        } else if (id === 'sicoob') {
          webhook = `Webhook PIX · ${apiBase}/webhooks/sicoob/pix/${providerSlug}`;
        }

        return { id, meta, configured, sandbox, detail, webhook };
      }),
    [efiConfig, asaasConfig, sicoobConfig, apiBase, providerSlug],
  );

  const filtered = items.filter((item) => {
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      item.meta.name.toLowerCase().includes(q) ||
      item.meta.methods.some((m) => m.toLowerCase().includes(q));
    const matchStatus =
      !statusFilter ||
      (statusFilter === 'configured' && item.configured) ||
      (statusFilter === 'not_configured' && !item.configured);
    return matchSearch && matchStatus;
  });

  const showInternalInfo =
    !search.trim() ||
    'cobranca interna'.includes(search.toLowerCase()) ||
    'pix'.includes(search.toLowerCase()) ||
    search.toLowerCase().includes('intern');

  const openConfig = (id: GatewayId) => {
    setConfigGateway(id);
    setMenuOpen(null);
  };

  const copyWebhook = (text: string) => {
    navigator.clipboard.writeText(text);
    setMenuOpen(null);
  };

  const webhookUrl = (id: GatewayId) => {
    if (id === 'efi') return `${apiBase}/webhooks/efi/pix/${providerSlug}`;
    if (id === 'asaas') return `${apiBase}/webhooks/asaas/${providerSlug}`;
    return `${apiBase}/webhooks/sicoob/pix/${providerSlug}`;
  };

  const inp =
    'px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-primary focus:outline-none';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Gateway de Pagamento</h1>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <input
          placeholder="Buscar por nome ou metodo (PIX, Boleto)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${inp} flex-1`}
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inp}>
          <option value="">Todos os status</option>
          <option value="configured">Configurados</option>
          <option value="not_configured">Nao configurados</option>
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 bg-gray-100 dark:bg-gray-800 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 && !showInternalInfo ? (
        <div className="text-center py-12 text-gray-500">
          <CreditCard size={40} className="mx-auto mb-2 opacity-50" />
          <p>Nenhum gateway encontrado.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {showInternalInfo && (
            <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-4 flex items-center gap-4">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0"
                style={{ backgroundColor: '#DC2626' }}
              >
                PI
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold">Cobranca Interna</span>
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">
                    PIX
                  </span>
                </div>
                <p className="text-sm text-gray-500">
                  Gerencie contas PIX proprias (QR Code EMV) em Contas Portadoras.
                </p>
                <p className="text-xs text-gray-400 mt-0.5">Baixa manual — sem webhook</p>
              </div>
              <Link
                href="/configuracoes/portadores"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] shrink-0"
              >
                Contas Portadoras
                <ArrowRight size={16} />
              </Link>
            </div>
          )}

          {filtered.map((item) => (
            <div
              key={item.id}
              className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-4 flex items-center gap-4"
            >
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0"
                style={{ backgroundColor: item.meta.color }}
              >
                {item.meta.initials}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold">{item.meta.name}</span>
                  {item.meta.methods.map((method) => (
                    <span
                      key={method}
                      className="px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"
                    >
                      {method}
                    </span>
                  ))}
                  {item.configured && item.sandbox !== null && (
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">
                      {item.sandbox ? 'Sandbox' : 'Producao'}
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium ${
                      item.configured
                        ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300'
                        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                    }`}
                  >
                    {item.configured ? 'configurado' : 'nao configurado'}
                  </span>
                </div>
                <p className="text-sm text-gray-500 truncate">{item.detail}</p>
                <p className="text-xs text-gray-400 mt-0.5 truncate">{item.webhook}</p>
              </div>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen(menuOpen === item.id ? null : item.id)}
                  className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <MoreVertical size={18} />
                </button>
                {menuOpen === item.id && (
                  <div className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg z-10 py-1 text-sm">
                    <button
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800"
                      onClick={() => openConfig(item.id)}
                    >
                      {item.configured ? 'Editar configuracao' : 'Configurar'}
                    </button>
                    <button
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800"
                      onClick={() => copyWebhook(webhookUrl(item.id))}
                    >
                      Copiar URL webhook
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <GatewayConfigModal
        open={!!configGateway}
        gateway={configGateway}
        efiConfig={efiConfig}
        asaasConfig={asaasConfig}
        sicoobConfig={sicoobConfig}
        providerSlug={providerSlug}
        onClose={() => setConfigGateway(null)}
        onSaved={loadConfigs}
      />
    </div>
  );
}
