'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getPops } from '@/lib/network-api';
import {
  CONTRACT_STATUS_OPTIONS,
  createAlertRule,
  extractApiError,
  fromDaysOffset,
  getAlertRule,
  joinCsv,
  listMessagingConfigs,
  MessagingConfig,
  RD_NEXUS_TEMPLATE_EXAMPLE,
  splitCsv,
  toDaysOffset,
  updateAlertRule,
  WEEKDAY_OPTIONS,
} from '@/lib/messaging';

type PopOption = { id: number; name: string };

type Props = {
  open: boolean;
  mode: 'create' | 'edit';
  ruleId?: number;
  onClose: () => void;
  onSaved: () => void;
};

const inp =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary dark:border-gray-700 dark:bg-gray-900';

const DEFAULT_ALERT_TEMPLATE =
  'Ola {{cliente}}, sua fatura de {{valor}} vence em {{vencimento}}. Contrato {{contrato_id}}.';

export default function MessagingAlertRuleModal({
  open,
  mode,
  ruleId,
  onClose,
  onSaved,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [configs, setConfigs] = useState<MessagingConfig[]>([]);
  const [pops, setPops] = useState<PopOption[]>([]);

  const [description, setDescription] = useState('');
  const [messagingConfigId, setMessagingConfigId] = useState('');
  const [absDays, setAbsDays] = useState('0');
  const [direction, setDirection] = useState<'before' | 'after'>('before');
  const [messageTemplate, setMessageTemplate] = useState('');
  const [contractStatuses, setContractStatuses] = useState<string[]>(['active']);
  const [weekdays, setWeekdays] = useState<string[]>([]);
  const [popIds, setPopIds] = useState<string[]>([]);
  const [attachBoleto, setAttachBoleto] = useState(false);
  const [active, setActive] = useState(true);

  useEffect(() => {
    if (!open) return;
    setError('');

    Promise.all([
      listMessagingConfigs().then((r) => setConfigs(Array.isArray(r.data) ? r.data : [])),
      getPops().then((r) => setPops(Array.isArray(r.data) ? r.data : [])),
    ]).catch(() => {});

    if (mode === 'create') {
      setDescription('');
      setMessagingConfigId('');
      setAbsDays('0');
      setDirection('before');
      setMessageTemplate(DEFAULT_ALERT_TEMPLATE);
      setContractStatuses(['active']);
      setWeekdays([]);
      setPopIds([]);
      setAttachBoleto(false);
      setActive(true);
      return;
    }

    if (!ruleId) return;
    setLoading(true);
    getAlertRule(ruleId)
      .then(({ data }) => {
        setDescription(data.description);
        setMessagingConfigId(String(data.messaging_config_id));
        const parsed = fromDaysOffset(data.days_offset);
        setAbsDays(String(parsed.absDays));
        setDirection(parsed.direction);
        setMessageTemplate(data.message_template);
        setContractStatuses(splitCsv(data.contract_statuses));
        setWeekdays(splitCsv(data.weekdays));
        setPopIds(splitCsv(data.pop_ids));
        setAttachBoleto(!!data.attach_boleto);
        setActive(!!data.active);
      })
      .catch((err) => setError(extractApiError(err, 'Erro ao carregar regra')))
      .finally(() => setLoading(false));
  }, [open, mode, ruleId]);

  if (!open) return null;

  const selectedConfig = configs.find((cfg) => String(cfg.id) === messagingConfigId);
  const isRdNexus = selectedConfig?.driver === 'rd_nexus';

  const toggleMulti = (current: string[], value: string): string[] =>
    current.includes(value) ? current.filter((v) => v !== value) : [...current, value];

  const handleConfigChange = (nextId: string) => {
    const next = configs.find((cfg) => String(cfg.id) === nextId);
    const nextIsRd = next?.driver === 'rd_nexus';
    if (mode === 'create') {
      const untouched =
        messageTemplate === DEFAULT_ALERT_TEMPLATE ||
        messageTemplate === RD_NEXUS_TEMPLATE_EXAMPLE;
      if (untouched) {
        setMessageTemplate(nextIsRd ? RD_NEXUS_TEMPLATE_EXAMPLE : DEFAULT_ALERT_TEMPLATE);
      }
    }
    if (nextIsRd) setAttachBoleto(false);
    setMessagingConfigId(nextId);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!description.trim()) {
      setError('Descricao e obrigatoria');
      return;
    }
    if (!messagingConfigId) {
      setError('Selecione uma conta');
      return;
    }
    if (!messageTemplate.trim()) {
      setError('Template da mensagem e obrigatorio');
      return;
    }
    if (!contractStatuses.length) {
      setError('Selecione ao menos um status de contrato');
      return;
    }

    const days = parseInt(absDays, 10);
    if (Number.isNaN(days) || days < 0) {
      setError('Informe um numero valido de dias');
      return;
    }

    const payload = {
      messaging_config_id: Number(messagingConfigId),
      description: description.trim(),
      days_offset: toDaysOffset(days, direction),
      message_template: messageTemplate,
      contract_statuses: joinCsv(contractStatuses) || 'active',
      weekdays: joinCsv(weekdays),
      pop_ids: joinCsv(popIds),
      attach_boleto: isRdNexus ? false : attachBoleto,
      active,
    };

    setBusy(true);
    try {
      if (mode === 'create') {
        await createAlertRule(payload);
      } else if (ruleId) {
        await updateAlertRule(ruleId, payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(extractApiError(err, 'Erro ao salvar regra'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#111111]">
        <h2 className="text-lg font-semibold">
          {mode === 'create' ? 'Nova regra de aviso' : 'Editar regra de aviso'}
        </h2>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium">Descricao</label>
              <input
                type="text"
                className={inp}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={150}
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Conta</label>
              <select
                className={inp}
                value={messagingConfigId}
                onChange={(e) => handleConfigChange(e.target.value)}
                required
              >
                <option value="">Selecione...</option>
                {configs.map((cfg) => (
                  <option key={cfg.id} value={cfg.id}>
                    {cfg.apelido || `Conta #${cfg.id}`}
                    {!cfg.active ? ' (inativa)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">Dias</label>
                <input
                  type="number"
                  min={0}
                  className={inp}
                  value={absDays}
                  onChange={(e) => setAbsDays(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Em relacao ao vencimento</label>
                <select
                  className={inp}
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as 'before' | 'after')}
                >
                  <option value="before">Antes do vencimento</option>
                  <option value="after">Depois do vencimento</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Template da mensagem</label>
              <textarea
                className={`${inp} min-h-[100px]`}
                value={messageTemplate}
                onChange={(e) => setMessageTemplate(e.target.value)}
                required
              />
              <p className="mt-1 text-xs text-gray-500">
                {isRdNexus
                  ? 'O texto e o codigo do modelo no chat, com os dados separados por |. O cliente abre o boleto pelo link em {link_cobranca}.'
                  : 'Use chaves simples ou duplas. O Chat RD-Nexus usa o formato #modelo|{variavel}|{variavel}.'}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {'{cliente}'} nome completo, {'{cliente1}'} primeiro nome, {'{cliente2}'} segundo nome,{' '}
                {'{idcontrato}'} contrato, {'{idcliente}'} cliente, {'{titulo}'} fatura, {'{valor}'}{' '}
                total da fatura, {'{valor_desc}'} com desconto ou corrigido se estiver em atraso,{' '}
                {'{vencimento}'} e {'{vencimento_original}'}, {'{link_cobranca}'} link do boleto,{' '}
                {'{linhadigitavel}'}, {'{codigopix}'}, {'{provedor}'}.
              </p>
            </div>

            {!isRdNexus && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={attachBoleto}
                onChange={(e) => setAttachBoleto(e.target.checked)}
              />
              <span>
                Anexar boleto em PDF
                <span className="mt-0.5 block text-xs text-gray-500">
                  Gera e anexa o PDF do boleto na mensagem. Pode deixar o envio mais lento para
                  faturas sem PDF ja salvo (o sistema gera na hora).
                </span>
              </span>
            </label>
            )}

            <div>
              <p className="mb-2 text-sm font-medium">Status de contrato</p>
              <div className="flex flex-wrap gap-2">
                {CONTRACT_STATUS_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2 py-1 text-xs dark:border-gray-700"
                  >
                    <input
                      type="checkbox"
                      checked={contractStatuses.includes(opt.value)}
                      onChange={() => setContractStatuses(toggleMulti(contractStatuses, opt.value))}
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">Dias da semana (opcional)</p>
              <p className="mb-2 text-xs text-gray-500">Vazio = todos os dias</p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2 py-1 text-xs dark:border-gray-700"
                  >
                    <input
                      type="checkbox"
                      checked={weekdays.includes(opt.value)}
                      onChange={() => setWeekdays(toggleMulti(weekdays, opt.value))}
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">POPs (opcional)</p>
              <p className="mb-2 text-xs text-gray-500">Vazio = todos os POPs</p>
              {pops.length === 0 ? (
                <p className="text-xs text-gray-500">Nenhum POP cadastrado.</p>
              ) : (
                <div className="max-h-32 overflow-y-auto rounded-lg border border-gray-200 p-2 dark:border-gray-700">
                  <div className="flex flex-wrap gap-2">
                    {pops.map((pop) => (
                      <label
                        key={pop.id}
                        className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2 py-1 text-xs dark:border-gray-700"
                      >
                        <input
                          type="checkbox"
                          checked={popIds.includes(String(pop.id))}
                          onChange={() => setPopIds(toggleMulti(popIds, String(pop.id)))}
                        />
                        {pop.name}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              Regra ativa
            </label>

            {error && <p className="text-sm text-red-500">{error}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm dark:border-gray-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                Salvar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
