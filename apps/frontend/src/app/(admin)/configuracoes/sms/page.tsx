'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  History,
  Loader2,
  MessageSquare,
  MoreVertical,
  Play,
  Plus,
  Send,
  Star,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { TabBar } from '@/components/ui/TabBar';
import MessagingConfigModal from '@/components/messaging/MessagingConfigModal';
import MessagingAlertRuleModal from '@/components/messaging/MessagingAlertRuleModal';
import MessagingTestSendModal from '@/components/messaging/MessagingTestSendModal';
import MessagingBulkCampaignModal from '@/components/messaging/MessagingBulkCampaignModal';
import MessagingBulkCampaignDetailModal from '@/components/messaging/MessagingBulkCampaignDetailModal';
import {
  BulkCampaign,
  cancelBulkCampaign,
  deleteAlertRule,
  deleteMessagingConfig,
  extractApiError,
  formatDaysOffsetLabel,
  listAlertRules,
  listBulkCampaigns,
  listMessagingConfigs,
  listMessagingLogs,
  MessagingAlertRule,
  MessagingAlertRunSummary,
  MessagingConfig,
  MessagingLogItem,
  MESSAGING_CHANNEL_LABELS,
  MESSAGING_DRIVER_LABELS,
  runAlertRuleNow,
  runAlertsNow,
  setDefaultMessagingConfig,
  toggleMessagingConfigActive,
} from '@/lib/messaging';

type TabId = 'configs' | 'rules' | 'logs' | 'bulk';

const LOG_PURPOSE_LABELS: Record<string, string> = {
  billing: 'Cobranca',
  manual: 'Manual',
  bulk: 'Lote',
  occurrence: 'Ocorrencia',
  password_recovery: 'Recuperacao',
};

function formatLogDateTime(value: string): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '—';
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw);
  if (!hasZone) {
    const utc = new Date(raw.replace(' ', 'T') + 'Z');
    if (!Number.isNaN(utc.getTime())) {
      const parts = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(utc);
      const pick = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((part) => part.type === type)?.value || '';
      let hour = pick('hour');
      if (hour === '24') hour = '00';
      return `${pick('day')}/${pick('month')}/${pick('year')} ${hour}:${pick('minute')}`;
    }
  }
  const [datePart, timePart] = raw.replace('T', ' ').split(' ');
  const [y, m, d] = (datePart || '').split('-');
  if (!y || !m || !d) return raw;
  return `${d}/${m}/${y} ${(timePart || '').slice(0, 5)}`;
}

function LogStatusBadge({ status }: { status: string }) {
  const cls =
    status === 'sent'
      ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
      : status === 'failed'
        ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400';
  const label =
    status === 'sent' ? 'Enviado' : status === 'failed' ? 'Falhou' : 'Na fila';
  return (
    <span className={`rounded-full px-2 py-1 text-xs font-medium ${cls}`}>{label}</span>
  );
}

function BulkStatusBadge({
  campaign,
}: {
  campaign: BulkCampaign;
}) {
  const status = campaign.status;
  if (status === 'processing') {
    return (
      <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
        Processando ({campaign.sent_count} de {campaign.total_recipients} enviados)
      </span>
    );
  }
  const map: Record<string, { cls: string; label: string }> = {
    draft: {
      cls: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
      label: 'Rascunho',
    },
    queued: {
      cls: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
      label: 'Na fila',
    },
    completed: {
      cls: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
      label: 'Concluida',
    },
    cancelled: {
      cls: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
      label: 'Cancelada',
    },
  };
  const item = map[status] || map.draft;
  return (
    <span className={`rounded-full px-2 py-1 text-xs font-medium ${item.cls}`}>
      {item.label}
    </span>
  );
}

const inp =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900';

type ConfigConfirmAction =
  | { type: 'set-default'; config: MessagingConfig }
  | { type: 'toggle'; config: MessagingConfig }
  | { type: 'delete'; config: MessagingConfig };

type RuleConfirmAction = { type: 'delete' | 'test'; rule: MessagingAlertRule };

function PurposeBadges({ config }: { config: MessagingConfig }) {
  const items: string[] = [];
  if (config.purpose_billing) items.push('Cobranca');
  if (config.purpose_occurrence) items.push('Ocorrencia');
  if (config.purpose_password_recovery) items.push('Recuperacao');
  if (!items.length) return <span className="text-xs text-gray-400">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((label) => (
        <span
          key={label}
          className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300"
        >
          {label}
        </span>
      ))}
    </div>
  );
}

export default function MensageriaPage() {
  const [tab, setTab] = useState<TabId>('configs');

  const [configs, setConfigs] = useState<MessagingConfig[]>([]);
  const [rules, setRules] = useState<MessagingAlertRule[]>([]);
  const [loadingConfigs, setLoadingConfigs] = useState(true);
  const [loadingRules, setLoadingRules] = useState(true);
  const [error, setError] = useState('');

  const [configMenuOpen, setConfigMenuOpen] = useState<number | null>(null);
  const [ruleMenuOpen, setRuleMenuOpen] = useState<number | null>(null);
  const [configConfirm, setConfigConfirm] = useState<ConfigConfirmAction | null>(null);
  const [ruleConfirm, setRuleConfirm] = useState<RuleConfirmAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [configModalMode, setConfigModalMode] = useState<'create' | 'edit'>('create');
  const [editConfigId, setEditConfigId] = useState<number | undefined>();

  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleModalMode, setRuleModalMode] = useState<'create' | 'edit'>('create');
  const [editRuleId, setEditRuleId] = useState<number | undefined>();

  const [testSendConfig, setTestSendConfig] = useState<MessagingConfig | null>(null);

  const [runNowBusy, setRunNowBusy] = useState(false);
  const [runNowSummary, setRunNowSummary] = useState<MessagingAlertRunSummary | null>(null);
  const [runNowTitle, setRunNowTitle] = useState('Resultado do teste manual');

  const [logs, setLogs] = useState<MessagingLogItem[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsPage, setLogsPage] = useState(1);
  const [logsLimit] = useState(20);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logStatusFilter, setLogStatusFilter] = useState('');
  const [logPurposeFilter, setLogPurposeFilter] = useState('');
  const [logConfigFilter, setLogConfigFilter] = useState('');
  const [logDateFrom, setLogDateFrom] = useState('');
  const [logDateTo, setLogDateTo] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [detailLog, setDetailLog] = useState<MessagingLogItem | null>(null);

  const [campaigns, setCampaigns] = useState<BulkCampaign[]>([]);
  const [campaignsTotal, setCampaignsTotal] = useState(0);
  const [campaignsPage, setCampaignsPage] = useState(1);
  const [campaignsLimit] = useState(20);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkDetailId, setBulkDetailId] = useState<number | null>(null);

  const loadConfigs = useCallback(async () => {
    setLoadingConfigs(true);
    try {
      const { data } = await listMessagingConfigs();
      setConfigs(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao carregar contas'));
      setConfigs([]);
    } finally {
      setLoadingConfigs(false);
    }
  }, []);

  const loadRules = useCallback(async () => {
    setLoadingRules(true);
    try {
      const { data } = await listAlertRules();
      setRules(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao carregar regras de aviso'));
      setRules([]);
    } finally {
      setLoadingRules(false);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const { data } = await listMessagingLogs({
        page: logsPage,
        limit: logsLimit,
        status: logStatusFilter || undefined,
        purpose: logPurposeFilter || undefined,
        messaging_config_id: logConfigFilter ? Number(logConfigFilter) : undefined,
        date_from: logDateFrom || undefined,
        date_to: logDateTo || undefined,
        search: logSearch.trim() || undefined,
      });
      setLogs(Array.isArray(data.items) ? data.items : []);
      setLogsTotal(Number(data.total) || 0);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao carregar historico'));
      setLogs([]);
      setLogsTotal(0);
    } finally {
      setLoadingLogs(false);
    }
  }, [
    logsPage,
    logsLimit,
    logStatusFilter,
    logPurposeFilter,
    logConfigFilter,
    logDateFrom,
    logDateTo,
    logSearch,
  ]);

  const loadCampaigns = useCallback(async () => {
    setLoadingCampaigns(true);
    try {
      const { data } = await listBulkCampaigns({
        page: campaignsPage,
        limit: campaignsLimit,
      });
      setCampaigns(Array.isArray(data.items) ? data.items : []);
      setCampaignsTotal(Number(data.total) || 0);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao carregar campanhas'));
      setCampaigns([]);
      setCampaignsTotal(0);
    } finally {
      setLoadingCampaigns(false);
    }
  }, [campaignsPage, campaignsLimit]);

  useEffect(() => {
    loadConfigs();
    loadRules();
  }, [loadConfigs, loadRules]);

  useEffect(() => {
    if (tab === 'logs') {
      loadLogs();
    }
  }, [tab, loadLogs]);

  useEffect(() => {
    if (tab === 'bulk') {
      loadCampaigns();
    }
  }, [tab, loadCampaigns]);

  const handleCancelCampaign = async (campaign: BulkCampaign) => {
    if (
      !confirm(
        'Cancelar esta campanha? Destinatarios ainda nao enviados nao receberao a mensagem.',
      )
    ) {
      return;
    }
    setActionBusy(true);
    setError('');
    try {
      await cancelBulkCampaign(campaign.id);
      await loadCampaigns();
    } catch (err) {
      setError(extractApiError(err, 'Erro ao cancelar campanha'));
    } finally {
      setActionBusy(false);
    }
  };

  const openCreateConfig = () => {
    setConfigModalMode('create');
    setEditConfigId(undefined);
    setConfigModalOpen(true);
  };

  const openEditConfig = (config: MessagingConfig) => {
    setConfigModalMode('edit');
    setEditConfigId(config.id);
    setConfigModalOpen(true);
    setConfigMenuOpen(null);
  };

  const openCreateRule = () => {
    setRuleModalMode('create');
    setEditRuleId(undefined);
    setRuleModalOpen(true);
  };

  const openEditRule = (rule: MessagingAlertRule) => {
    setRuleModalMode('edit');
    setEditRuleId(rule.id);
    setRuleModalOpen(true);
    setRuleMenuOpen(null);
  };

  const runConfigConfirm = async () => {
    if (!configConfirm) return;
    setActionBusy(true);
    setError('');
    try {
      if (configConfirm.type === 'set-default') {
        await setDefaultMessagingConfig(configConfirm.config.id);
      } else if (configConfirm.type === 'delete') {
        const { data } = await deleteMessagingConfig(configConfirm.config.id);
        if (data.warning) {
          alert(`Conta excluida.\n\n${data.warning}`);
        }
      } else {
        await toggleMessagingConfigActive(configConfirm.config.id);
      }
      setConfigConfirm(null);
      await loadConfigs();
    } catch (err) {
      setError(extractApiError(err, 'Erro ao executar acao'));
    } finally {
      setActionBusy(false);
      setConfigMenuOpen(null);
    }
  };

  const runRuleConfirm = async () => {
    if (!ruleConfirm) return;
    if (ruleConfirm.type === 'test') {
      const rule = ruleConfirm.rule;
      setRuleConfirm(null);
      await handleRunRule(rule);
      return;
    }
    setActionBusy(true);
    setError('');
    try {
      await deleteAlertRule(ruleConfirm.rule.id);
      setRuleConfirm(null);
      await loadRules();
    } catch (err) {
      setError(extractApiError(err, 'Erro ao excluir regra'));
    } finally {
      setActionBusy(false);
      setRuleMenuOpen(null);
    }
  };

  const handleRunNow = async () => {
    setRunNowBusy(true);
    setRunNowSummary(null);
    setRunNowTitle('Resultado do teste manual');
    setError('');
    try {
      const { data } = await runAlertsNow();
      setRunNowSummary(data);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao executar avisos'));
    } finally {
      setRunNowBusy(false);
    }
  };

  const handleRunRule = async (rule: MessagingAlertRule) => {
    setRunNowBusy(true);
    setRunNowSummary(null);
    setRunNowTitle(`Resultado do teste: ${rule.description}`);
    setError('');
    try {
      const { data } = await runAlertRuleNow(rule.id);
      setRunNowSummary(data);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao testar a regra'));
    } finally {
      setRunNowBusy(false);
      setRuleMenuOpen(null);
    }
  };

  const tabs = [
    { id: 'configs', label: 'Contas', icon: MessageSquare },
    { id: 'rules', label: 'Regras de Aviso Automatico', icon: Bell },
    { id: 'logs', label: 'Historico', icon: History },
    { id: 'bulk', label: 'Envio em Lote', icon: Send },
  ];

  const logsTotalPages = Math.max(1, Math.ceil(logsTotal / logsLimit));
  const campaignsTotalPages = Math.max(1, Math.ceil(campaignsTotal / campaignsLimit));

  const configLabel = (id: number) => {
    const cfg = configs.find((c) => c.id === id);
    return cfg?.apelido || `Conta #${id}`;
  };

  return (
    <div>
      <PageHeader
        title="SMS e WhatsApp"
        subtitle="Configure contas de envio (SMS e WhatsApp) e regras de aviso automatico de cobranca (disparo diario as 09:00)."
        actions={
          tab === 'configs' ? (
            <button type="button" onClick={openCreateConfig} className="btn-primary">
              <Plus size={16} />
              Nova conta
            </button>
          ) : tab === 'rules' ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRunNow}
                disabled={runNowBusy}
                className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:hover:bg-gray-800"
              >
                {runNowBusy ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Play size={16} />
                )}
                Testar agora
              </button>
              <button type="button" onClick={openCreateRule} className="btn-primary">
                <Plus size={16} />
                Nova regra
              </button>
            </div>
          ) : tab === 'bulk' ? (
            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              className="btn-primary"
            >
              <Plus size={16} />
              Nova Campanha
            </button>
          ) : undefined
        }
      />

      <TabBar tabs={tabs} active={tab} onChange={(id) => setTab(id as TabId)} className="mb-6" />

      {error && <p className="mb-4 text-sm text-red-500">{error}</p>}

      {tab === 'configs' && (
        <>
          {loadingConfigs ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            </div>
          ) : configs.length === 0 ? (
            <div className="provix-card py-16 text-center">
              <MessageSquare className="mx-auto mb-3 h-10 w-10 text-gray-400" />
              <p className="text-sm provix-label">Nenhuma conta cadastrada.</p>
              <p className="mt-1 text-xs text-gray-500">
                Use Nova conta para configurar um gateway HTTP ou o Chat RD-Nexus.
              </p>
            </div>
          ) : (
            <div className="provix-table-wrap overflow-visible">
              <table className="provix-table">
                <thead>
                  <tr>
                    <th>Apelido</th>
                    <th>Driver</th>
                    <th>Canal</th>
                    <th>Finalidades</th>
                    <th>Status</th>
                    <th>Padrao</th>
                    <th>Acoes</th>
                  </tr>
                </thead>
                <tbody>
                  {configs.map((config) => (
                    <tr key={config.id}>
                      <td className="font-medium">
                        {config.apelido || `Conta #${config.id}`}
                        <span className="ml-2 text-xs text-gray-400">id {config.id}</span>
                      </td>
                      <td>{MESSAGING_DRIVER_LABELS[config.driver] || config.driver}</td>
                      <td>{MESSAGING_CHANNEL_LABELS[config.channel] || config.channel}</td>
                      <td>
                        <PurposeBadges config={config} />
                      </td>
                      <td>
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium ${
                            config.active
                              ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                              : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                          }`}
                        >
                          {config.active ? 'Ativa' : 'Inativa'}
                        </span>
                      </td>
                      <td>
                        {config.is_default ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#DC2626]/15 px-2 py-1 text-xs font-semibold text-[#DC2626]">
                            <Star size={12} />
                            Padrao
                          </span>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                      <td className="relative overflow-visible">
                        <div className="relative inline-block">
                          <button
                            type="button"
                            onClick={() =>
                              setConfigMenuOpen(configMenuOpen === config.id ? null : config.id)
                            }
                            className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800"
                          >
                            <MoreVertical size={16} />
                          </button>
                          {configMenuOpen === config.id && (
                            <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-lg dark:border-gray-700 dark:bg-[#1a1a1a]">
                              <button
                                type="button"
                                className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                onClick={() => openEditConfig(config)}
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                onClick={() => {
                                  setTestSendConfig(config);
                                  setConfigMenuOpen(null);
                                }}
                              >
                                Testar envio
                              </button>
                              {config.active && !config.is_default && (
                                <button
                                  type="button"
                                  className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                  onClick={() => {
                                    setConfigConfirm({ type: 'set-default', config });
                                    setConfigMenuOpen(null);
                                  }}
                                >
                                  Tornar padrao
                                </button>
                              )}
                              <button
                                type="button"
                                className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                onClick={() => {
                                  setConfigConfirm({ type: 'toggle', config });
                                  setConfigMenuOpen(null);
                                }}
                              >
                                {config.active ? 'Desativar' : 'Ativar'}
                              </button>
                              <button
                                type="button"
                                className="w-full px-3 py-2 text-left text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950"
                                onClick={() => {
                                  setConfigConfirm({ type: 'delete', config });
                                  setConfigMenuOpen(null);
                                }}
                              >
                                Excluir
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'rules' && (
        <>
          {runNowSummary && (
            <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-700 dark:bg-gray-900/50">
              <p className="font-medium">{runNowTitle}</p>
              <ul className="mt-2 grid gap-1 text-xs text-gray-600 dark:text-gray-400 sm:grid-cols-2">
                <li>Regras processadas: {runNowSummary.rulesProcessed}</li>
                <li>Regras puladas (dia da semana): {runNowSummary.rulesSkippedWeekday}</li>
                <li>Faturas avaliadas: {runNowSummary.invoicesEvaluated}</li>
                <li>Mensagens enviadas: {runNowSummary.sent}</li>
                <li>Sem telefone: {runNowSummary.skippedNoPhone}</li>
                <li>Promessa ativa: {runNowSummary.skippedActivePromise}</li>
                <li>Dedup (ja enviado hoje): {runNowSummary.skippedDedup}</li>
                <li>Erros: {runNowSummary.errors}</li>
              </ul>
            </div>
          )}

          {loadingRules ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            </div>
          ) : rules.length === 0 ? (
            <div className="provix-card py-16 text-center">
              <Bell className="mx-auto mb-3 h-10 w-10 text-gray-400" />
              <p className="text-sm provix-label">Nenhuma regra de aviso cadastrada.</p>
              <p className="mt-1 text-xs text-gray-500">
                Crie uma regra vinculada a uma conta ativa.
              </p>
            </div>
          ) : (
            <div className="provix-table-wrap overflow-visible">
              <table className="provix-table">
                <thead>
                  <tr>
                    <th>Descricao</th>
                    <th>Dias</th>
                    <th>Conta vinculada</th>
                    <th>Status</th>
                    <th>Acoes</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((rule) => (
                    <tr key={rule.id}>
                      <td className="font-medium">{rule.description}</td>
                      <td>{formatDaysOffsetLabel(rule.days_offset)}</td>
                      <td>
                        {rule.config?.apelido || `Conta #${rule.messaging_config_id}`}
                      </td>
                      <td>
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium ${
                            rule.active
                              ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                              : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                          }`}
                        >
                          {rule.active ? 'Ativa' : 'Inativa'}
                        </span>
                      </td>
                      <td className="relative overflow-visible">
                        <div className="relative inline-block">
                          <button
                            type="button"
                            onClick={() =>
                              setRuleMenuOpen(ruleMenuOpen === rule.id ? null : rule.id)
                            }
                            className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800"
                          >
                            <MoreVertical size={16} />
                          </button>
                          {ruleMenuOpen === rule.id && (
                            <div className="absolute right-0 top-full z-50 mt-1 w-40 rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-lg dark:border-gray-700 dark:bg-[#1a1a1a]">
                              <button
                                type="button"
                                className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                                onClick={() => openEditRule(rule)}
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                disabled={runNowBusy}
                                className="w-full px-3 py-2 text-left hover:bg-gray-50 disabled:opacity-50 dark:hover:bg-gray-800"
                                onClick={() => {
                                  setRuleConfirm({ type: 'test', rule });
                                  setRuleMenuOpen(null);
                                }}
                              >
                                Testar
                              </button>
                              <button
                                type="button"
                                className="w-full px-3 py-2 text-left text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950"
                                onClick={() => {
                                  setRuleConfirm({ type: 'delete', rule });
                                  setRuleMenuOpen(null);
                                }}
                              >
                                Excluir
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'logs' && (
        <>
          <div className="mb-4 grid gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-[#111111] sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Status</label>
              <select
                className={inp}
                value={logStatusFilter}
                onChange={(e) => {
                  setLogStatusFilter(e.target.value);
                  setLogsPage(1);
                }}
              >
                <option value="">Todos</option>
                <option value="sent">Enviado</option>
                <option value="failed">Falhou</option>
                <option value="queued">Na fila</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Finalidade</label>
              <select
                className={inp}
                value={logPurposeFilter}
                onChange={(e) => {
                  setLogPurposeFilter(e.target.value);
                  setLogsPage(1);
                }}
              >
                <option value="">Todas</option>
                <option value="billing">Cobranca</option>
                <option value="manual">Manual</option>
                <option value="bulk">Lote</option>
                <option value="occurrence">Ocorrencia</option>
                <option value="password_recovery">Recuperacao</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Conta</label>
              <select
                className={inp}
                value={logConfigFilter}
                onChange={(e) => {
                  setLogConfigFilter(e.target.value);
                  setLogsPage(1);
                }}
              >
                <option value="">Todas</option>
                {configs.map((cfg) => (
                  <option key={cfg.id} value={cfg.id}>
                    {cfg.apelido || `Conta #${cfg.id}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Data inicial</label>
              <input
                type="date"
                className={inp}
                value={logDateFrom}
                onChange={(e) => {
                  setLogDateFrom(e.target.value);
                  setLogsPage(1);
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Data final</label>
              <input
                type="date"
                className={inp}
                value={logDateTo}
                onChange={(e) => {
                  setLogDateTo(e.target.value);
                  setLogsPage(1);
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Busca</label>
              <input
                type="text"
                className={inp}
                placeholder="Destino ou mensagem"
                value={logSearch}
                onChange={(e) => {
                  setLogSearch(e.target.value);
                  setLogsPage(1);
                }}
              />
            </div>
          </div>

          {loadingLogs ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            </div>
          ) : logs.length === 0 ? (
            <div className="provix-card py-16 text-center">
              <History className="mx-auto mb-3 h-10 w-10 text-gray-400" />
              <p className="text-sm provix-label">Nenhum envio registrado.</p>
              <p className="mt-1 text-xs text-gray-500">
                O historico aparece apos testes ou avisos automaticos.
              </p>
            </div>
          ) : (
            <>
              <div className="provix-table-wrap">
                <table className="provix-table">
                  <thead>
                    <tr>
                      <th>Data/Hora</th>
                      <th>Destino</th>
                      <th>Finalidade</th>
                      <th>Conta</th>
                      <th>Regra</th>
                      <th>Status</th>
                      <th>Acoes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="whitespace-nowrap text-sm">
                          {formatLogDateTime(log.created_at)}
                        </td>
                        <td className="font-mono text-sm">{log.destination}</td>
                        <td>{LOG_PURPOSE_LABELS[log.purpose] || log.purpose}</td>
                        <td>{log.apelido || (log.messaging_config_id ? `#${log.messaging_config_id}` : '—')}</td>
                        <td>{log.alert_rule_description || '—'}</td>
                        <td>
                          <LogStatusBadge status={log.status} />
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => setDetailLog(log)}
                            className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                          >
                            Ver detalhes
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {logsTotalPages > 1 && (
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-sm provix-label">{logsTotal} registro(s)</span>
                  <div className="flex gap-1">
                    {Array.from({ length: logsTotalPages }, (_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setLogsPage(i + 1)}
                        className={`rounded px-3 py-1 text-sm ${logsPage === i + 1 ? 'btn-primary' : 'btn-neutral'}`}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {tab === 'bulk' && (
        <>
          {loadingCampaigns ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            </div>
          ) : campaigns.length === 0 ? (
            <div className="provix-card py-16 text-center">
              <Send className="mx-auto mb-3 h-10 w-10 text-gray-400" />
              <p className="text-sm provix-label">Nenhuma campanha de envio em lote.</p>
              <p className="mt-1 text-xs text-gray-500">
                Crie uma campanha para enviar a mesma mensagem a varios clientes.
              </p>
            </div>
          ) : (
            <>
              <div className="provix-table-wrap">
                <table className="provix-table">
                  <thead>
                    <tr>
                      <th>Descricao</th>
                      <th>Conta</th>
                      <th>Status</th>
                      <th>Destinatarios</th>
                      <th>Criada em</th>
                      <th>Acoes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.map((c) => (
                      <tr key={c.id}>
                        <td className="max-w-[220px] truncate font-medium" title={c.description}>
                          {c.description}
                        </td>
                        <td>{configLabel(c.messaging_config_id)}</td>
                        <td>
                          <BulkStatusBadge campaign={c} />
                        </td>
                        <td className="text-sm">
                          {c.total_recipients}
                          <span className="ml-1 text-xs text-gray-500">
                            (env {c.sent_count} / falha {c.failed_count} / skip {c.skipped_count})
                          </span>
                        </td>
                        <td className="whitespace-nowrap text-sm">
                          {formatLogDateTime(c.created_at)}
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            <button
                              type="button"
                              onClick={() => setBulkDetailId(c.id)}
                              className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                            >
                              Ver detalhes
                            </button>
                            {(c.status === 'queued' || c.status === 'processing') && (
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => handleCancelCampaign(c)}
                                className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                              >
                                Cancelar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {campaignsTotalPages > 1 && (
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-sm provix-label">{campaignsTotal} campanha(s)</span>
                  <div className="flex gap-1">
                    {Array.from({ length: campaignsTotalPages }, (_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setCampaignsPage(i + 1)}
                        className={`rounded px-3 py-1 text-sm ${campaignsPage === i + 1 ? 'btn-primary' : 'btn-neutral'}`}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      <MessagingConfigModal
        open={configModalOpen}
        mode={configModalMode}
        configId={editConfigId}
        onClose={() => setConfigModalOpen(false)}
        onSaved={loadConfigs}
      />

      <MessagingAlertRuleModal
        open={ruleModalOpen}
        mode={ruleModalMode}
        ruleId={editRuleId}
        onClose={() => setRuleModalOpen(false)}
        onSaved={loadRules}
      />

      <MessagingTestSendModal
        open={!!testSendConfig}
        config={testSendConfig}
        onClose={() => setTestSendConfig(null)}
      />

      <MessagingBulkCampaignModal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        onSaved={loadCampaigns}
      />

      <MessagingBulkCampaignDetailModal
        open={!!bulkDetailId}
        campaignId={bulkDetailId}
        onClose={() => setBulkDetailId(null)}
        onUpdated={loadCampaigns}
      />

      {configConfirm && (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <h3 className="text-lg font-semibold">
              {configConfirm.type === 'set-default'
                ? 'Tornar conta padrao'
                : configConfirm.type === 'delete'
                  ? 'Excluir conta'
                  : 'Alterar status da conta'}
            </h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
              {configConfirm.type === 'set-default'
                ? `A conta "${configConfirm.config.apelido || `#${configConfirm.config.id}`}" passara a ser a padrao para selecao na interface.`
                : configConfirm.type === 'delete'
                  ? `Excluir a conta "${configConfirm.config.apelido || `#${configConfirm.config.id}`}"? Regras de aviso que a usam deixarao de disparar.`
                  : `Confirma ${configConfirm.config.active ? 'desativar' : 'ativar'} a conta "${configConfirm.config.apelido || `#${configConfirm.config.id}`}"?`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfigConfirm(null)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={runConfigConfirm}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {actionBusy ? 'Processando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {ruleConfirm && (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <h3 className="text-lg font-semibold">
              {ruleConfirm.type === 'test' ? 'Testar regra de aviso' : 'Excluir regra de aviso'}
            </h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
              {ruleConfirm.type === 'test'
                ? `Enviar agora a regra "${ruleConfirm.rule.description}" para as faturas que entram nela? Clientes que se encaixam recebem a mensagem.`
                : `Excluir a regra "${ruleConfirm.rule.description}"? Esta acao nao pode ser desfeita.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setRuleConfirm(null)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={runRuleConfirm}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {actionBusy
                  ? 'Processando...'
                  : ruleConfirm.type === 'test'
                    ? 'Testar'
                    : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {detailLog && (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
            <h3 className="text-lg font-semibold">Detalhes do envio #{detailLog.id}</h3>
            <div className="mt-4 space-y-3 text-sm">
              <p>
                <span className="font-medium">Data/Hora:</span>{' '}
                {formatLogDateTime(detailLog.created_at)}
              </p>
              <p>
                <span className="font-medium">Destino:</span> {detailLog.destination}
              </p>
              <p>
                <span className="font-medium">Finalidade:</span>{' '}
                {LOG_PURPOSE_LABELS[detailLog.purpose] || detailLog.purpose}
              </p>
              <p>
                <span className="font-medium">Conta:</span>{' '}
                {detailLog.apelido ||
                  (detailLog.messaging_config_id
                    ? `#${detailLog.messaging_config_id}`
                    : '—')}
              </p>
              <p>
                <span className="font-medium">Regra:</span>{' '}
                {detailLog.alert_rule_description || '—'}
              </p>
              <p>
                <span className="font-medium">Status:</span>{' '}
                <LogStatusBadge status={detailLog.status} />
              </p>
              <div>
                <p className="mb-1 font-medium">Mensagem</p>
                <pre className="whitespace-pre-wrap break-words rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs dark:border-gray-700 dark:bg-gray-900">
                  {detailLog.message}
                </pre>
              </div>
              <div>
                <p className="mb-1 font-medium">Resposta do provedor</p>
                <pre className="whitespace-pre-wrap break-words rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs dark:border-gray-700 dark:bg-gray-900">
                  {detailLog.provider_response || '—'}
                </pre>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setDetailLog(null)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
