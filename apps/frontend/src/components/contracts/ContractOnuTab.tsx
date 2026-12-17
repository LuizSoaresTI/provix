'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import {
  IoCheckmarkOutline,
  IoCopyOutline,
  IoFlashOutline,
  IoGitNetworkOutline,
  IoRefreshOutline,
  IoSearchOutline,
  IoServerOutline,
  IoSyncOutline,
  IoTrashOutline,
  IoWarningOutline,
} from 'react-icons/io5';
import { useToast } from '@/components/ui/Toast';
import { getContract } from '@/lib/isp-api';
import {
  autofindOnus,
  checkOnuStatus,
  getContractOnu,
  getOlts,
  getOltPonOnus,
  getOltProvisionContext,
  getTemplates,
  previewTemplate,
  provisionOnu,
  removeOnu,
  resetOnu,
} from '@/lib/olt-api';
import {
  oltRxValueClass,
  onuRxAlert,
  onuRxValueClass,
  rxReturnAlert,
} from '@/lib/optical-signal';

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendente',
  provisioned: 'Provisionada',
  removed: 'Removida',
  error: 'Erro',
};

type AutofindOnu = {
  serial_number: string;
  fsp: string;
  slot: string;
  port: string;
  ont_id?: string;
  vendor_id?: string;
  equipment_id?: string;
  autofind_time?: string;
};

type OltRow = {
  id: number;
  name: string;
  model?: string;
  ip_address: string;
  active: number;
  vendor?: 'huawei' | 'parks' | 'zte' | '2flex';
  default_vlan?: number | null;
  default_lineprofile?: string | null;
  default_srvprofile?: string | null;
  default_gemport?: number | null;
  tr069_profile_id?: number | null;
};

type ZteOnuType = { onu_type: string; description?: string };

export default function ContractOnuTab({ contractId }: { contractId: string }) {
  const toast = useToast();
  const [olts, setOlts] = useState<OltRow[]>([]);
  const [onu, setOnu] = useState<any>(null);
  const [contract, setContract] = useState<any>(null);
  const [statusData, setStatusData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [fiberDisconnectedConfirmed, setFiberDisconnectedConfirmed] = useState(false);
  const [log, setLog] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [lastScanAt, setLastScanAt] = useState<string | null>(null);

  const [autofindOpen, setAutofindOpen] = useState(false);
  const [autofindLoading, setAutofindLoading] = useState(false);
  const [autofindOlt, setAutofindOlt] = useState<OltRow | null>(null);
  const [foundOnus, setFoundOnus] = useState<AutofindOnu[]>([]);

  const [provisionOpen, setProvisionOpen] = useState(false);
  const [configureWan, setConfigureWan] = useState(false);
  const [provisionLoading, setProvisionLoading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewScript, setPreviewScript] = useState('');
  const [previewName, setPreviewName] = useState('');
  const [templates, setTemplates] = useState<{ id: number; name: string }[]>([]);
  const [portalReady, setPortalReady] = useState(false);

  const [provForm, setProvForm] = useState({
    olt_id: 0,
    serial_number: '',
    fsp: '',
    slot: 0,
    port: 0,
    ont_id: 0,
    lineprofile: '',
    srvprofile: '',
    vlan: 0,
    descricao: '',
    onu_type: '',
    template_id: 0,
  });
  const [onuTypes, setOnuTypes] = useState<ZteOnuType[]>([]);
  const [onuTypesLoading, setOnuTypesLoading] = useState(false);
  const [onuTypesError, setOnuTypesError] = useState(false);
  const [detectedModel, setDetectedModel] = useState('');
  const [ponIdsLoading, setPonIdsLoading] = useState(false);
  const [ponIdsError, setPonIdsError] = useState(false);
  const [nextFreeOnuId, setNextFreeOnuId] = useState<number | null>(null);
  const [occupiedOnuIds, setOccupiedOnuIds] = useState<number[]>([]);

  const isZteOlt = autofindOlt?.vendor === 'zte';
  const is2flexOlt = autofindOlt?.vendor === '2flex';
  const isHuaweiAutofind = !autofindOlt?.vendor || autofindOlt.vendor === 'huawei';
  const pppoeCompleto = contract?.pppoe_completo === true || contract?.pppoe_completo === 1;
  const hasTr069Profile = autofindOlt?.tr069_profile_id != null;
  const autoOntIdVendor = isZteOlt || is2flexOlt;

  const loadOlts = useCallback(async () => {
    try {
      const { data } = await getOlts();
      setOlts(Array.isArray(data) ? data.filter((o: OltRow) => o.active) : []);
    } catch {
      setOlts([]);
    }
  }, []);

  const loadOnu = useCallback(async () => {
    try {
      const { data } = await getContractOnu(contractId);
      if (data) {
        setOnu(data);
        setLog(data.provision_log || '');
        return data;
      }
      setOnu(null);
      return null;
    } catch {
      setOnu(null);
      return null;
    }
  }, [contractId]);

  const loadContract = useCallback(async () => {
    try {
      const { data } = await getContract(contractId);
      setContract(data);
    } catch {
      setContract(null);
    }
  }, [contractId]);

  const fetchLiveSignal = useCallback(
    async (ontId: number | string | null | undefined) => {
      if (ontId == null) return;
      setChecking(true);
      try {
        const { data } = await checkOnuStatus(contractId);
        setStatusData(data);
        if (data.error) {
          toast.error(data.error);
          return;
        }
        if (data.onu?.last_signal != null) {
          setOnu((prev: any) => (prev ? { ...prev, ...data.onu } : data.onu));
        }
      } catch (e: any) {
        toast.error(
          e.response?.data?.message ||
            e.response?.data?.error ||
            e.message ||
            'Erro ao consultar sinal na OLT',
        );
      } finally {
        setChecking(false);
      }
    },
    [contractId, toast],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setStatusData(null);
    setFiberDisconnectedConfirmed(false);
    Promise.all([loadOlts(), loadOnu(), loadContract()])
      .then(async ([, onuData]) => {
        if (cancelled) return;
        setLoading(false);
        if (onuData && onuData.ont_id != null) {
          await fetchLiveSignal(onuData.ont_id);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadOlts, loadOnu, loadContract, fetchLiveSignal, contractId]);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  const handleAutofind = async (olt: OltRow) => {
    if (autofindLoading) return;

    setAutofindOlt(olt);
    setAutofindOpen(true);
    setAutofindLoading(true);
    setFoundOnus([]);
    try {
      const { data } = await autofindOnus(olt.id);
      setFoundOnus(data.onus || []);
      setLastScanAt(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao buscar ONUs');
      setAutofindOpen(false);
    } finally {
      setAutofindLoading(false);
    }
  };

  const openProvision = async (selected: AutofindOnu) => {
    if (!autofindOlt) return;
    setAutofindOpen(false);
    const slot = parseInt(selected.slot, 10) || 0;
    const port = parseInt(selected.port, 10) || 0;
    setProvForm({
      olt_id: autofindOlt.id,
      serial_number: selected.serial_number,
      fsp: selected.fsp,
      slot,
      port,
      // ZTE: NAO defaultar para 1 — ID 1 frequentemente ja esta ocupado e a OLT
      // sobrescreve a ONU existente. Preenchemos o proximo livre apos consultar a porta.
      ont_id: parseInt(selected.ont_id || '0', 10) || 0,
      lineprofile: autofindOlt.default_lineprofile || '',
      srvprofile: autofindOlt.default_srvprofile || '',
      vlan: autofindOlt.default_vlan ?? 0,
      descricao: '',
      // ZTE: NAO pre-preenche com o modelo detectado (equipment_id). O modelo fisico
      // (ex: 2F-FX1200) frequentemente NAO e um onu-type REGISTRADO na OLT; enviar isso
      // faz a OLT recusar ('%Code 63904: Not support this ONU'). O operador escolhe um
      // tipo registrado no datalist; se o modelo detectado bater exatamente com um tipo
      // registrado, pre-selecionamos apos carregar a lista (abaixo).
      onu_type: '',
      template_id: 0,
    });
    setDetectedModel(autofindOlt.vendor === 'zte' ? selected.equipment_id || '' : '');
    setNextFreeOnuId(null);
    setOccupiedOnuIds([]);
    setPonIdsError(false);
    setPonIdsLoading(false);
    try {
      const { data } = await getTemplates(autofindOlt.id);
      setTemplates(Array.isArray(data) ? data : []);
    } catch {
      setTemplates([]);
    }
    // Tipos de ONU + IDs ocupados em UMA sessao Telnet (evita 2 logins).
    setOnuTypes([]);
    setOnuTypesError(false);
    setOnuTypesLoading(false);
    if (autofindOlt.vendor === 'zte') {
      const model = selected.equipment_id || '';
      setOnuTypesLoading(true);
      setPonIdsLoading(true);
      getOltProvisionContext(autofindOlt.id, slot, port)
        .then(({ data }) => {
          const list: ZteOnuType[] = Array.isArray(data?.onu_types) ? data.onu_types : [];
          setOnuTypes(list);
          setOnuTypesError(list.length === 0);
          const match = list.find((t) => t.onu_type.toLowerCase() === model.toLowerCase());
          if (match) setProvForm((f) => ({ ...f, onu_type: match.onu_type }));

          const occupied: number[] = Array.isArray(data?.occupied_ids) ? data.occupied_ids : [];
          const nextFree =
            data?.next_free_id != null && Number(data.next_free_id) > 0
              ? Number(data.next_free_id)
              : null;
          setOccupiedOnuIds(occupied);
          setNextFreeOnuId(nextFree);
          setPonIdsError(false);
          if (nextFree) {
            setProvForm((f) => (f.ont_id > 0 ? f : { ...f, ont_id: nextFree }));
          }
        })
        .catch(() => {
          setOnuTypes([]);
          setOnuTypesError(true);
          setOccupiedOnuIds([]);
          setNextFreeOnuId(null);
          setPonIdsError(true);
        })
        .finally(() => {
          setOnuTypesLoading(false);
          setPonIdsLoading(false);
        });
    } else if (autofindOlt.vendor === '2flex') {
      // 2Flex: ONU ID e atribuido automaticamente (proximo livre na porta).
      setPonIdsLoading(true);
      getOltPonOnus(autofindOlt.id, slot, port)
        .then(({ data }) => {
          const occupied: number[] = Array.isArray(data?.occupied_ids) ? data.occupied_ids : [];
          const nextFree =
            data?.next_free_id != null && Number(data.next_free_id) > 0
              ? Number(data.next_free_id)
              : null;
          setOccupiedOnuIds(occupied);
          setNextFreeOnuId(nextFree);
          setPonIdsError(false);
          if (nextFree) {
            setProvForm((f) => ({ ...f, ont_id: nextFree }));
          }
        })
        .catch(() => {
          setOccupiedOnuIds([]);
          setNextFreeOnuId(null);
          setPonIdsError(true);
        })
        .finally(() => {
          setPonIdsLoading(false);
        });
    }
    setConfigureWan(false);
    setProvisionOpen(true);
  };

  const buildOnuData = () => {
    const base: Record<string, unknown> = {
      olt_id: provForm.olt_id,
      serial_number: provForm.serial_number,
      fsp: provForm.fsp,
      slot: provForm.slot,
      port: provForm.port,
      ont_id: provForm.ont_id,
      lineprofile: provForm.lineprofile,
      srvprofile: provForm.srvprofile,
      vlan: provForm.vlan,
      descricao: provForm.descricao,
    };
    // onu_type so e enviado para ZTE (obrigatorio la); irrelevante para huawei/parks.
    if (isZteOlt) base.onu_type = provForm.onu_type.trim();
    return base;
  };

  const handlePreview = async () => {
    if (!provForm.template_id) {
      alert('Selecione um template');
      return;
    }
    try {
      const { data } = await previewTemplate(provForm.template_id, {
        onu_data: buildOnuData(),
        contract_id: contractId,
        ...(configureWan && isHuaweiAutofind ? { configure_wan: true } : {}),
      });
      setPreviewName(data.template_name);
      setPreviewScript(data.script_preview);
      setPreviewOpen(true);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao gerar preview');
    }
  };

  const handleProvision = async () => {
    if (!provForm.template_id) {
      alert('Selecione um template');
      return;
    }
    if (isZteOlt && !provForm.onu_type.trim()) {
      alert('Tipo de ONU (onu_type) e obrigatorio para provisionamento ZTE');
      return;
    }
    if (isZteOlt && (!provForm.ont_id || provForm.ont_id < 1)) {
      alert('ONU ID e obrigatorio para ZTE. Informe um ID livre (1-128) desta porta PON.');
      return;
    }
    if (is2flexOlt && (!provForm.ont_id || provForm.ont_id < 1)) {
      alert(
        ponIdsLoading
          ? 'Aguarde: o sistema ainda esta consultando o proximo ONU ID livre na porta.'
          : 'Nao foi possivel obter ONU ID automatico nesta porta. Tente novamente.',
      );
      return;
    }
    if (is2flexOlt && ponIdsLoading) {
      alert('Aguarde a consulta do ONU ID automatico na OLT...');
      return;
    }
    if ((isZteOlt || is2flexOlt) && occupiedOnuIds.includes(provForm.ont_id)) {
      alert(
        `ONU ID ${provForm.ont_id} ja esta ocupado nesta porta.` +
          (nextFreeOnuId ? ` Use o ID livre ${nextFreeOnuId}.` : ' Escolha outro ID livre.') +
          ' Liberar neste ID derruba a outra cliente.',
      );
      return;
    }
    if (isZteOlt && ponIdsLoading) {
      alert('Aguarde a consulta dos IDs ocupados na porta antes de liberar.');
      return;
    }
    setProvisionLoading(true);
    try {
      const { data } = await provisionOnu(contractId, {
        template_id: provForm.template_id,
        onu_data: buildOnuData(),
        ...(configureWan && isHuaweiAutofind ? { configure_wan: true } : {}),
      });
      setLog(data.output || data.error || '');
      setProvisionOpen(false);
      setPreviewOpen(false);
      setConfigureWan(false);

      const provisionOk = data.success || data.status === 'provisioned';
      if (provisionOk) {
        toast.success(
          data.message ||
            `ONU liberada com sucesso na OLT${data.ont_id != null ? ` (ONTID ${data.ont_id})` : ''}.`,
        );
      } else {
        const detail =
          data.message ||
          data.error ||
          (data.output ? String(data.output).slice(-400) : '');
        toast.error(detail || 'Falha na liberacao da ONU');
      }

      const onuAfter = await loadOnu();
      if (provisionOk && onuAfter?.ont_id != null) {
        await fetchLiveSignal(onuAfter.ont_id);
      }
    } catch (e: any) {
      const status = e.response?.status;
      const msg =
        e.code === 'ECONNABORTED'
          ? 'Tempo esgotado aguardando a OLT (mais de 5 min). Verifique o log e tente novamente.'
          : status === 502 || status === 504
            ? 'Servidor demorou para responder. A operacao pode ainda estar rodando na OLT.'
            : e.response?.data?.message || e.response?.data?.error || 'Erro ao liberar ONU';
      toast.error(msg);
    } finally {
      setProvisionLoading(false);
    }
  };

  const handleRemove = async () => {
    if (!confirm('ATENCAO: A ONU sera removida da OLT. Continuar?')) return;
    const linkedOltForRemove = onu?.olt_id ? olts.find((olt) => olt.id === onu.olt_id) : null;
    const parksOlt = linkedOltForRemove?.vendor === 'parks';
    setRemoving(true);
    try {
      const { data } = await removeOnu(contractId, {
        fiber_disconnected_confirmed: parksOlt ? fiberDisconnectedConfirmed : undefined,
      });
      setLog(data.output || data.error || '');
      setFiberDisconnectedConfirmed(false);

      const removeOk = data.success || data.status === 'removed';
      if (removeOk) {
        toast.success(data.message || 'ONU removida com sucesso da OLT.');
      } else {
        const detail =
          data.message ||
          data.error ||
          (data.output ? String(data.output).slice(-400) : '');
        toast.error(detail || 'Falha na remocao da ONU');
      }

      await loadOnu();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Erro ao remover ONU');
    } finally {
      setRemoving(false);
    }
  };

  const handleReset = async () => {
    if (!confirm('A ONU sera reiniciada. O provisionamento nao sera apagado. Continuar?')) return;
    setResetting(true);
    try {
      const { data } = await resetOnu(contractId);
      if (data.output || data.error) {
        setLog(data.output || data.error || '');
      }

      if (data.success) {
        toast.success(data.message || 'ONU reiniciada na OLT.');
        if (onu?.ont_id != null) {
          await fetchLiveSignal(onu.ont_id);
        }
      } else {
        const detail =
          data.message ||
          data.error ||
          (data.output ? String(data.output).slice(-400) : '');
        toast.error(detail || 'Falha ao reiniciar a ONU');
      }
    } catch (e: any) {
      toast.error(
        e.response?.data?.message || e.response?.data?.error || 'Erro ao reiniciar ONU',
      );
    } finally {
      setResetting(false);
    }
  };

  const formatAutofindTime = (t?: string) => {
    if (!t) return '—';
    try {
      return new Date(t).toLocaleString('pt-BR');
    } catch {
      return t.slice(0, 16);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-[20px] border border-black/[0.06] bg-white py-14 text-xs text-gray-400 dark:border-white/[0.08] dark:bg-[#15171C]">
        <IoSyncOutline size={18} className="animate-spin" />
        <span>Carregando OLTs e status óptico...</span>
      </div>
    );
  }

  const vendorLabel = (v?: string) => {
    switch (v) {
      case 'huawei':
        return 'Huawei Enterprise';
      case 'zte':
        return 'ZTE GPON';
      case 'parks':
        return 'Parks Fiber';
      case '2flex':
        return '2Flex GPON';
      default:
        return 'OLT GPON';
    }
  };

  const copyInline = async (key: string, text?: string | null) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      toast.error('Não foi possível copiar');
    }
  };

  const online = statusData?.online;
  const signal = statusData?.signal ?? onu?.last_signal;
  const oltRxSignal = statusData?.olt_rx_signal ?? null;
  const onuSignalAlert = onuRxAlert(signal);
  const returnSignalAlert = rxReturnAlert(signal, oltRxSignal);
  const hasProvisioned = onu && onu.status === 'provisioned';
  const hasOnuRecord = onu && onu.status !== 'removed';
  const linkedOlt = onu?.olt_id ? olts.find((olt) => olt.id === onu.olt_id) : null;
  const isParksOlt = linkedOlt?.vendor === 'parks';
  const isHuaweiOlt = !linkedOlt?.vendor || linkedOlt.vendor === 'huawei';
  const canRemoveOnu =
    hasOnuRecord &&
    (isParksOlt ? true : onu.ont_id != null) &&
    ['provisioned', 'error', 'pending'].includes(onu.status);
  const canResetOnu =
    hasOnuRecord &&
    onu.ont_id != null &&
    isHuaweiOlt &&
    (onu.status === 'provisioned' || onu.status === 'error');
  const parksRemoveReady = !isParksOlt || fiberDisconnectedConfirmed;
  const canCheckSignal = onu && onu.ont_id != null;
  const showProvisionedBlock =
    hasOnuRecord &&
    (hasProvisioned || canCheckSignal || onu.status === 'error' || onu.status === 'pending');

  return (
    <div className="rounded-[20px] border border-black/[0.06] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,21,0.03)] dark:border-white/[0.08] dark:bg-[#15171C]">
      {/* Cabeçalho principal FTTx / ONU */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-[#F5F6F8] text-gray-800 dark:bg-white/[0.06] dark:text-white">
            <IoGitNetworkOutline size={19} />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-gray-900 dark:text-white">FTTx / ONU</h3>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-white/50">
              OLTs disponíveis para varredura e provisionamento de equipamentos ópticos (ONU/ONT)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-black/[0.07] bg-[#FAFBFD] px-3 py-1 text-[11px] font-semibold text-gray-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/80">
            {olts.length} {olts.length === 1 ? 'OLT Ativa na Rede' : 'OLTs Ativas na Rede'}
          </span>
          <span className="rounded-full border border-black/[0.07] bg-[#FAFBFD] px-3 py-1 text-[11px] font-semibold text-gray-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/80">
            Tecnologia: GPON
          </span>
        </div>
      </div>

      {/* Layout 2 colunas: Esquerda (OLTs / ONU Provisionada) + Direita (Status & Diagnóstico) */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Coluna Esquerda (8 cols) */}
        <div className="xl:col-span-8">
          {showProvisionedBlock ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                    {hasProvisioned
                      ? 'ONU Provisionada'
                      : onu.status === 'error'
                        ? 'ONU com Erro'
                        : 'ONU Cadastrada'}
                  </h4>
                  <p className="mt-0.5 text-[11.5px] text-gray-500 dark:text-white/50">
                    Equipamento óptico vinculado a este contrato
                  </p>
                </div>

                {canCheckSignal && (
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => void fetchLiveSignal(onu.ont_id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85"
                  >
                    <IoRefreshOutline size={13} className={checking ? 'animate-spin' : ''} />
                    <span>{checking ? 'Consultando...' : 'Atualizar Sinal'}</span>
                  </button>
                )}
              </div>

              <div className="rounded-2xl border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                      Serial
                    </span>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-gray-900 dark:text-white">
                        {onu.serial_number}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyInline('serial', onu.serial_number)}
                        className="text-gray-400 hover:text-gray-800 dark:hover:text-white"
                      >
                        {copiedKey === 'serial' ? (
                          <IoCheckmarkOutline size={13} className="text-emerald-600" />
                        ) : (
                          <IoCopyOutline size={13} />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                      OLT
                    </span>
                    <span className="mt-0.5 block text-xs font-semibold text-gray-900 dark:text-white">
                      {onu.olt_name || '—'}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                      Slot / Port / ONT
                    </span>
                    <span className="mt-0.5 block font-mono text-xs font-semibold text-gray-900 dark:text-white">
                      {onu.slot ?? 0}/{onu.port ?? 0}/{onu.ont_id ?? '—'}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                      Status
                    </span>
                    <span className="mt-0.5 block text-xs font-semibold text-gray-900 dark:text-white">
                      {STATUS_LABEL[onu.status] || onu.status}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                      Status OLT
                    </span>
                    <div className="mt-0.5 text-xs">
                      {checking ? (
                        <span className="inline-flex items-center gap-1 text-gray-400">
                          <IoSyncOutline size={13} className="animate-spin" />
                          Consultando OLT...
                        </span>
                      ) : online === true ? (
                        <span className="inline-flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          ONLINE
                        </span>
                      ) : online === false ? (
                        <span className="inline-flex items-center gap-1.5 font-bold text-rose-600 dark:text-rose-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                          OFFLINE
                        </span>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </div>
                  </div>

                  {hasProvisioned && (
                    <div>
                      <span className="block text-[11px] font-medium text-gray-400 dark:text-white/45">
                        Template usado
                      </span>
                      <span className="mt-0.5 block text-xs font-semibold text-gray-900 dark:text-white">
                        {onu.template_name || '—'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Sinais Ópticos */}
                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-black/[0.06] pt-4 sm:grid-cols-2 dark:border-white/[0.08]">
                  <div className="rounded-xl bg-[#FAFBFD] px-3.5 py-2.5 dark:bg-white/[0.03]">
                    <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-gray-400">
                      ONT Rx
                    </span>
                    <div className={`mt-1 text-sm font-bold tabular-nums ${onuRxValueClass(signal)}`}>
                      {signal != null ? `${Number(signal).toFixed(2)} dBm` : '—'}
                      {onuSignalAlert && (
                        <span className={`ml-2 text-xs font-semibold ${onuSignalAlert.className}`}>
                          {onuSignalAlert.label}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#FAFBFD] px-3.5 py-2.5 dark:bg-white/[0.03]">
                    <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-gray-400">
                      OLT Rx ONT
                    </span>
                    <div
                      className={`mt-1 text-sm font-bold tabular-nums ${oltRxValueClass(signal, oltRxSignal)}`}
                    >
                      {oltRxSignal != null ? `${Number(oltRxSignal).toFixed(2)} dBm` : '—'}
                      {returnSignalAlert && (
                        <span className={`ml-2 text-xs font-semibold ${returnSignalAlert.className}`}>
                          {returnSignalAlert.label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Alerta Parks + Ações */}
                <div className="mt-4 space-y-3 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                  {canRemoveOnu && isParksOlt && (
                    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/25 dark:bg-amber-500/10">
                      <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                        <IoWarningOutline size={16} className="mt-0.5 shrink-0" />
                        <p className="text-xs leading-relaxed">
                          Atenção: OLTs Parks podem sofrer dano na porta PON se uma ONU for removida
                          sem antes desconectar fisicamente a fibra ou desligar o equipamento do
                          cliente. Confirme que isso já foi feito antes de continuar.
                        </p>
                      </div>
                      <label className="flex cursor-pointer items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-[#111215]"
                          checked={fiberDisconnectedConfirmed}
                          onChange={(e) => setFiberDisconnectedConfirmed(e.target.checked)}
                        />
                        <span>Confirmo que a fibra/equipamento foi desconectado fisicamente</span>
                      </label>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {canResetOnu && (
                      <button
                        type="button"
                        onClick={handleReset}
                        disabled={resetting || removing}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300"
                      >
                        <IoRefreshOutline size={13} className={resetting ? 'animate-spin' : ''} />
                        <span>{resetting ? 'Reiniciando...' : 'Reiniciar ONU'}</span>
                      </button>
                    )}
                    {canRemoveOnu && (
                      <button
                        type="button"
                        onClick={handleRemove}
                        disabled={removing || resetting || !parksRemoveReady}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400"
                      >
                        <IoTrashOutline size={13} />
                        <span>{removing ? 'Removendo...' : 'Remover ONU'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <h4 className="text-xs font-bold text-gray-900 dark:text-white">OLTs Disponíveis</h4>
              <p className="mt-0.5 text-[11.5px] text-gray-500 dark:text-white/50">
                Selecione uma OLT para buscar a ONU do cliente
              </p>

              {olts.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-black/10 bg-[#FAFBFD] px-5 py-10 text-center text-xs text-gray-500 dark:border-white/10 dark:bg-white/[0.02]">
                  Nenhuma OLT cadastrada. Configure em Configurações → OLTs.
                </div>
              ) : (
                <div className="mt-3.5 space-y-3">
                  {olts.map((olt) => {
                    const scanningThis = autofindLoading && autofindOlt?.id === olt.id;
                    return (
                      <div
                        key={olt.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/[0.07] bg-white p-4 transition-colors hover:border-black/15 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/20"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            Ativa / Online
                          </span>

                          <div>
                            <div className="text-[14px] font-bold uppercase tracking-tight text-gray-900 dark:text-white">
                              {olt.name}
                            </div>
                            <div className="text-xs text-gray-500 dark:text-white/50">
                              {[olt.model, vendorLabel(olt.vendor)].filter(Boolean).join(' • ')}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11.5px] text-gray-500 dark:text-white/55">
                            <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-gray-800 dark:text-white/85">
                              {olt.ip_address}
                              <button
                                type="button"
                                onClick={() => void copyInline(`olt-${olt.id}`, olt.ip_address)}
                                className="text-gray-400 hover:text-gray-800 dark:hover:text-white"
                                title="Copiar IP da OLT"
                              >
                                {copiedKey === `olt-${olt.id}` ? (
                                  <IoCheckmarkOutline size={12} className="text-emerald-600" />
                                ) : (
                                  <IoCopyOutline size={12} />
                                )}
                              </button>
                            </span>
                            {olt.default_vlan != null && (
                              <span>
                                VLAN padrão:{' '}
                                <strong className="font-semibold text-gray-800 dark:text-white/85">
                                  {olt.default_vlan}
                                </strong>
                              </span>
                            )}
                            {olt.default_lineprofile && (
                              <span>
                                Lineprofile:{' '}
                                <strong className="font-semibold text-gray-800 dark:text-white/85">
                                  {olt.default_lineprofile}
                                </strong>
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleAutofind(olt)}
                          disabled={autofindLoading}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#111215] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#272930] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-[#111215] dark:hover:bg-gray-200"
                        >
                          {scanningThis ? (
                            <IoSyncOutline size={14} className="animate-spin" />
                          ) : (
                            <IoSearchOutline size={14} />
                          )}
                          <span>{scanningThis ? 'Buscando...' : 'Buscar ONU'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Coluna Direita (4 cols): Status de Provisionamento & Diagnóstico */}
        <div className="xl:col-span-4">
          <h4 className="mb-3 text-xs font-bold text-gray-900 dark:text-white">
            Status de Provisionamento &amp; Diagnóstico
          </h4>

          <div className="rounded-2xl border border-black/[0.07] bg-[#FAFBFD] p-5 dark:border-white/[0.08] dark:bg-white/[0.02]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-white">
                <IoServerOutline size={14} className="text-gray-700 dark:text-white/80" />
                <span>Provisionamento de ONU</span>
              </div>

              {showProvisionedBlock ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  ONU vinculada
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-700 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
                  <IoWarningOutline size={11} />
                  Nenhuma ONU vinculada
                </span>
              )}
            </div>

            <p className="mt-3 text-xs leading-relaxed text-gray-500 dark:text-white/55">
              {showProvisionedBlock
                ? `ONU ${onu.serial_number} vinculada à OLT ${onu.olt_name || '—'}. Utilize as ações ao lado para consultar o sinal óptico, reiniciar ou desprovisionar.`
                : `Para ativar o acesso do cliente${contract?.client_name ? ` ${contract.client_name}` : ''}, selecione a OLT correspondente ao endereço e clique em "Buscar ONU" para localizar a ONT/ONU não provisionada.`}
            </p>

            {/* Box de diagnóstico + ação rápida */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#15171C]">
              <div className="space-y-0.5 text-[11px] text-gray-500 dark:text-white/55">
                <div>
                  Última varredura:{' '}
                  <strong className="font-semibold text-gray-900 dark:text-white">
                    {lastScanAt || 'Nunca realizada'}
                  </strong>
                </div>
                <div>
                  OLTs ativas:{' '}
                  <strong className="font-semibold text-gray-900 dark:text-white">
                    {olts.length}
                  </strong>
                </div>
              </div>

              {!showProvisionedBlock && olts.length > 0 && (
                <button
                  type="button"
                  disabled={autofindLoading}
                  onClick={() => handleAutofind(olts[0])}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[11px] font-semibold text-gray-800 transition-colors hover:bg-[#F5F6F8] disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/90"
                >
                  <IoFlashOutline size={13} />
                  <span>Varredura Automática</span>
                </button>
              )}
            </div>

            {/* Informações do Contrato */}
            <div className="mt-4 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
              <div className="mb-2.5 text-[11px] font-bold text-gray-900 dark:text-white">
                Informações do Contrato
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-[10.5px] font-medium text-gray-400 dark:text-white/45">
                    Perfil
                  </span>
                  <span className="mt-0.5 block truncate text-xs font-bold text-gray-900 dark:text-white">
                    {contract?.plan_name || '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10.5px] font-medium text-gray-400 dark:text-white/45">
                    PPPoE
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-xs font-semibold text-gray-900 dark:text-white">
                    {contract?.pppoe_username || '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {log && (
        <div className="mt-6 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
          <h4 className="mb-2.5 text-xs font-bold text-gray-900 dark:text-white">
            Log da última operação
          </h4>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-xl border border-black/[0.06] bg-[#111215] p-3.5 font-mono text-[11px] text-gray-200">
            {log}
          </pre>
        </div>
      )}

      {portalReady &&
        autofindOpen &&
        createPortal(
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
            <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-3xl p-6 border border-gray-200 dark:border-gray-800 max-h-[85vh] overflow-y-auto">
              <h2 className="text-lg font-semibold mb-4">
                {autofindLoading ? `Buscando ONUs em ${autofindOlt?.name}...` : `ONUs Encontradas — ${autofindOlt?.name}`}
              </h2>
              {autofindLoading ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="animate-spin text-[#DC2626]" size={32} />
                </div>
              ) : foundOnus.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <p>Nenhuma ONU encontrada.</p>
                  <p className="text-xs mt-2">Verifique se a fibra esta conectada e tente novamente.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-gray-500">
                        <th className="p-2">Serial Number</th>
                        <th className="p-2">PON Port</th>
                        <th className="p-2">Equipamento</th>
                        <th className="p-2">Encontrada em</th>
                        <th className="p-2"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {foundOnus.map((item) => (
                        <tr key={item.serial_number} className="border-b border-gray-100 dark:border-gray-800">
                          <td className="p-2 font-mono text-xs">{item.serial_number}</td>
                          <td className="p-2 font-mono">{item.fsp}</td>
                          <td className="p-2">
                            {item.equipment_id || '—'}
                            {item.vendor_id ? ` (${item.vendor_id})` : ''}
                          </td>
                          <td className="p-2 text-xs">{formatAutofindTime(item.autofind_time)}</td>
                          <td className="p-2">
                            <button
                              type="button"
                              onClick={() => openProvision(item)}
                              className="text-[#DC2626] hover:underline text-xs"
                            >
                              Selecionar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex justify-end mt-6">
                <button type="button" onClick={() => setAutofindOpen(false)} className="px-4 py-2 text-sm border rounded-lg">
                  Fechar
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {portalReady &&
        provisionOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-lg p-6 border border-gray-200 dark:border-gray-800 max-h-[90vh] overflow-y-auto">
              <h2 className="text-lg font-semibold mb-4">Provisionar ONU</h2>
              <p className="text-xs text-gray-500 mb-4">Dados preenchidos automaticamente:</p>
              <div className="grid grid-cols-2 gap-3 text-sm mb-4">
                <div>
                  <span className="text-gray-500 block">Contrato</span>
                  <span className="font-mono text-xs">{contractId.slice(0, 8)}...</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Login PPPoE</span>
                  <span className="font-mono">{contract?.pppoe_username || '—'}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Serial</span>
                  <span className="font-mono text-xs">{provForm.serial_number}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">PON Port</span>
                  <span className="font-mono">{provForm.fsp}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Slot</span>
                  <input type="number" className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700" value={provForm.slot} onChange={(e) => setProvForm({ ...provForm, slot: +e.target.value })} />
                </div>
                <div>
                  <span className="text-gray-500 block">Port</span>
                  <input type="number" className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700" value={provForm.port} onChange={(e) => setProvForm({ ...provForm, port: +e.target.value })} />
                </div>
                <div>
                  <span className="text-gray-500 block">
                    {isZteOlt || is2flexOlt ? 'ONU ID *' : 'ONT ID'}
                  </span>
                  <input
                    type="number"
                    min={autoOntIdVendor ? 1 : 0}
                    readOnly={is2flexOlt}
                    disabled={is2flexOlt && ponIdsLoading}
                    className={`w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700 ${
                      is2flexOlt ? 'opacity-80 cursor-not-allowed' : ''
                    }`}
                    value={provForm.ont_id || ''}
                    placeholder={
                      autoOntIdVendor
                        ? ponIdsLoading
                          ? 'Consultando IDs...'
                          : 'ID livre'
                        : undefined
                    }
                    onChange={(e) => {
                      if (is2flexOlt) return;
                      setProvForm({ ...provForm, ont_id: e.target.value === '' ? 0 : +e.target.value });
                    }}
                  />
                  {isZteOlt && (
                    <p className="text-xs text-gray-400 mt-1">
                      {ponIdsLoading
                        ? 'Consultando IDs e tipos na OLT...'
                        : ponIdsError
                          ? 'Nao foi possivel listar IDs da porta. Informe manualmente um ID livre (1-128). NUNCA use um ID ja ocupado — a OLT sobrescreve a outra ONU.'
                          : nextFreeOnuId
                            ? `Proximo ID livre sugerido: ${nextFreeOnuId}${
                                occupiedOnuIds.length
                                  ? ` (ocupados: ${occupiedOnuIds.slice(0, 12).join(', ')}${
                                      occupiedOnuIds.length > 12 ? '...' : ''
                                    })`
                                  : ''
                              }. Nao use ID ocupado.`
                            : 'Defina um ID livre (1-128) para esta ONU nesta porta PON.'}
                    </p>
                  )}
                  {is2flexOlt && (
                    <p className="text-xs text-gray-400 mt-1">
                      {ponIdsLoading
                        ? 'Consultando proximo ONU ID livre na OLT (automatico)...'
                        : ponIdsError
                          ? 'Falha ao consultar IDs da porta. Feche e abra o provisionamento novamente.'
                          : nextFreeOnuId
                            ? `ONU ID atribuido automaticamente: ${nextFreeOnuId} (proximo livre nesta porta).`
                            : 'Aguardando ONU ID automatico...'}
                    </p>
                  )}
                </div>
              </div>
              {isZteOlt && (
                <div className="mb-4">
                  <label className="text-gray-500 block mb-1">Tipo de ONU (modelo) *</label>
                  {onuTypesLoading ? (
                    <select
                      disabled
                      className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700 opacity-70"
                    >
                      <option>Carregando tipos da OLT... (pode levar ate ~90s)</option>
                    </select>
                  ) : onuTypes.length > 0 ? (
                    <select
                      className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700"
                      value={provForm.onu_type}
                      onChange={(e) => setProvForm({ ...provForm, onu_type: e.target.value })}
                    >
                      <option value="">Selecione um tipo registrado...</option>
                      {onuTypes.map((t) => (
                        <option key={t.onu_type} value={t.onu_type}>
                          {t.description ? `${t.onu_type} — ${t.description}` : t.onu_type}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <input
                        placeholder="Ex: ZTE-F660"
                        className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700"
                        value={provForm.onu_type}
                        onChange={(e) => setProvForm({ ...provForm, onu_type: e.target.value })}
                      />
                      <p className="text-xs text-amber-500 mt-1">
                        Nao foi possivel listar os tipos da OLT (offline?). Digite um tipo valido de
                        &quot;show onu-type gpon&quot;.
                      </p>
                    </>
                  )}
                  <p className="text-xs text-gray-400 mt-1">
                    {detectedModel
                      ? `Modelo detectado no hardware: ${detectedModel} (NAO e um tipo registrado, nao selecionavel). `
                      : ''}
                    Obrigatorio escolher um tipo REGISTRADO na OLT. Enviar um tipo nao registrado
                    faz a OLT recusar (Not support this ONU).
                  </p>
                </div>
              )}
              <p className="text-xs text-gray-500 mb-2">Dados adicionais (conforme template):</p>
              <div className="grid grid-cols-2 gap-3 text-sm mb-4">
                <div>
                  <label className="text-gray-500 block mb-1">Line Profile</label>
                  <input className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700" value={provForm.lineprofile} onChange={(e) => setProvForm({ ...provForm, lineprofile: e.target.value })} />
                </div>
                <div>
                  <label className="text-gray-500 block mb-1">Srv Profile</label>
                  <input className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700" value={provForm.srvprofile} onChange={(e) => setProvForm({ ...provForm, srvprofile: e.target.value })} />
                </div>
                <div>
                  <label className="text-gray-500 block mb-1">VLAN</label>
                  <input type="number" className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700" value={provForm.vlan} onChange={(e) => setProvForm({ ...provForm, vlan: +e.target.value })} />
                </div>
                <div>
                  <label className="text-gray-500 block mb-1">Descricao</label>
                  <input className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700" value={provForm.descricao} onChange={(e) => setProvForm({ ...provForm, descricao: e.target.value })} />
                </div>
              </div>
              <div className="mb-4">
                <label className="text-gray-500 block mb-1">Template *</label>
                <select
                  className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                  value={provForm.template_id || ''}
                  onChange={(e) => setProvForm({ ...provForm, template_id: +e.target.value })}
                >
                  <option value="">Selecionar template</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                {templates.length === 0 && (
                  <p className="text-xs text-orange-500 mt-1">Nenhum template para esta OLT. Cadastre em Configuracoes → OLTs → Templates.</p>
                )}
              </div>
              {isHuaweiAutofind && (
                <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 mb-4">
                  <label className="flex items-start gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={configureWan}
                      onChange={(e) => setConfigureWan(e.target.checked)}
                    />
                    <span>Configurar WAN</span>
                  </label>
                  <p className="text-xs text-gray-500 mt-1">
                    A OLT cria na ONT a WAN PPPoE com o login e a senha do contrato.
                  </p>
                  {configureWan && (
                    <>
                      {!pppoeCompleto && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 p-3 mt-3">
                          <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                            <IoWarningOutline size={18} className="shrink-0 mt-0.5" />
                            <p className="text-xs leading-relaxed">
                              Contrato sem login/senha PPPoE. Preencha o PPPoE do contrato para liberar com Configurar WAN.
                            </p>
                          </div>
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-3 text-sm mb-4 mt-3">
                        <div>
                          <label className="text-gray-500 block mb-1">Login PPPoE</label>
                          <input
                            readOnly
                            className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700 opacity-80 cursor-not-allowed"
                            value={contract?.pppoe_username || ''}
                          />
                        </div>
                        <div>
                          <label className="text-gray-500 block mb-1">Senha PPPoE</label>
                          <input
                            readOnly
                            className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700 opacity-80 cursor-not-allowed"
                            value={pppoeCompleto ? '••••••••' : ''}
                          />
                        </div>
                        <div>
                          <label className="text-gray-500 block mb-1">VLAN da WAN</label>
                          <input
                            readOnly
                            className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700 opacity-80 cursor-not-allowed"
                            value={provForm.vlan}
                          />
                        </div>
                        <div>
                          <label className="text-gray-500 block mb-1">Tipo de conexão</label>
                          <input
                            readOnly
                            className="w-full border rounded px-2 py-1 dark:bg-[#0a0a0a] dark:border-gray-700 opacity-80 cursor-not-allowed"
                            value={
                              hasTr069Profile
                                ? 'TR069_INTERNET'
                                : 'INTERNET (OLT sem profile TR-069)'
                            }
                          />
                        </div>
                      </div>
                      <p className="text-xs text-gray-500">
                        Login e senha vêm do contrato e não podem ser alterados aqui. A VLAN é a mesma do provisionamento.
                      </p>
                    </>
                  )}
                </div>
              )}
              {previewOpen && (
                <div className="mb-4 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="text-sm font-semibold">Preview — {previewName}</h3>
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(false)}
                      className="text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                    >
                      Ocultar
                    </button>
                  </div>
                  <pre
                    className="p-3 bg-gray-50 dark:bg-[#0a0a0a] rounded-lg text-xs font-mono max-h-56 overflow-auto whitespace-pre-wrap"
                    suppressHydrationWarning
                  >
                    {previewScript}
                  </pre>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => { setProvisionOpen(false); setPreviewOpen(false); setConfigureWan(false); }} className="px-4 py-2 text-sm border rounded-lg">Cancelar</button>
                <button type="button" onClick={handlePreview} className="px-4 py-2 text-sm border border-[#F97316] text-[#F97316] rounded-lg">Ver Preview do Script</button>
                <button type="button" onClick={handleProvision} disabled={provisionLoading || (configureWan && isHuaweiAutofind && !pppoeCompleto)} className="px-4 py-2 text-sm bg-[#DC2626] text-white rounded-lg disabled:opacity-50">
                  {provisionLoading ? 'Provisionando na OLT...' : 'Provisionar'}
                </button>
              </div>
              {provisionLoading && (
                <p className="text-xs text-gray-500 mt-2 text-right">
                  {is2flexOlt || isZteOlt || autofindOlt?.vendor === 'parks'
                    ? 'Conectando via Telnet na OLT. Pode levar ate 3 minutos — nao feche esta janela.'
                    : 'Conectando via SSH na OLT. Pode levar ate 3 minutos — nao feche esta janela.'}
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
