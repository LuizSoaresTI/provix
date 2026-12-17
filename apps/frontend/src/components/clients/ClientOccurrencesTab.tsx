'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Plus, ArrowLeft, Printer, CheckCircle2 } from 'lucide-react';
import { captureInstallGeoPosition } from '@/lib/stock-install-geo.util';
import api from '@/lib/api';
import {
  getClientOccurrences,
  getOccurrence,
  createOccurrence,
  updateOccurrence,
  getContractDataForOccurrence,
  getOccurrenceServiceOrders,
  getOccurrenceServiceOrder,
  createOccurrenceServiceOrder,
  updateOccurrenceServiceOrder,
  getOccurrenceServiceOrderPdfData,
} from '@/lib/occurrences-api';
import { toDatetimeLocalInput } from '@/lib/format-date';
import OccurrenceStatusBadge from '../contracts/OccurrenceStatusBadge';
import { openServiceOrderPrint, DEFAULT_SERVICES_DONE } from '../contracts/ServiceOrderPrint';
import { OS_REASONS, resolveOsReason } from '@/lib/os-reasons';
import { getUserOptions } from '@/lib/users-api';
import {
  OCCURRENCE_CATEGORIES,
  OCCURRENCE_SECTORS,
  occurrenceCategoryLabel,
  occurrenceSectorLabel,
} from '@/lib/occurrence-options';
import { useAuth } from '@/hooks/useAuth';
import { hasModulePermission } from '@/lib/permissions';

type View = 'list' | 'occurrence' | 'os';

const CONTRACT_STATUS: Record<string, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  suspended: 'Suspenso',
  cancelled: 'Cancelado',
};

type ContractOption = { id: string; plan_name?: string; status: string };

export default function ClientOccurrencesTab({
  clientId,
  clientName,
  contracts,
}: {
  clientId: string;
  clientName?: string;
  contracts: ContractOption[];
}) {
  const { permissions, user } = useAuth();
  const isTechnician = user?.role === 'technician';
  const canCreateOs = hasModulePermission(permissions, 'service_orders', 'create');
  const canEditOs = hasModulePermission(permissions, 'service_orders', 'edit');
  const searchParams = useSearchParams();
  const linkedOccurrence = Number(searchParams.get('ocorrencia'));
  const linkedOrder = Number(searchParams.get('os'));
  const openedLink = useRef('');
  const [view, setView] = useState<View>('list');
  const [occurrences, setOccurrences] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [contractData, setContractData] = useState<any>(null);
  const [activeContractId, setActiveContractId] = useState<string | null>(null);
  const [selectedOcc, setSelectedOcc] = useState<any>(null);
  const [serviceOrders, setServiceOrders] = useState<any[]>([]);
  const [selectedSo, setSelectedSo] = useState<any>(null);
  const [occSubTab, setOccSubTab] = useState<'occurrence' | 'os'>('occurrence');
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [users, setUsers] = useState<Array<{ id: number; name: string }>>([]);

  const [showNewOcc, setShowNewOcc] = useState(false);
  const [showNewOs, setShowNewOs] = useState(false);
  const [saving, setSaving] = useState(false);
  const [printingId, setPrintingId] = useState<number | null>(null);

  const emptyOcc = {
    contractId: '',
    title: '',
    description: '',
    type: 'remote' as 'remote' | 'presential',
    category: '',
    sector: '',
    responsibleUserId: '',
  };
  const [newOcc, setNewOcc] = useState(emptyOcc);
  const [resolution, setResolution] = useState('');
  const [newOs, setNewOs] = useState({
    reason: 'Corretiva',
    complaint: '',
    technicianId: '',
    scheduledAt: '',
    vehicle: '',
    vehicleKm: '',
  });
  const [soForm, setSoForm] = useState<any>(null);
  const [geoSuccessNotice, setGeoSuccessNotice] = useState('');
  const [geoNotice, setGeoNotice] = useState('');

  const loadContractData = useCallback(async (contractId: string) => {
    try {
      const r = await getContractDataForOccurrence(contractId);
      setContractData(r.data);
    } catch {
      setContractData(null);
    }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const r = await getClientOccurrences(clientId);
      setOccurrences(r.data);
    } catch {
      setOccurrences([]);
    }
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    loadList();
    api.get('/isp/users/technicians').then((r) => setTechnicians(r.data || [])).catch(() => {});
    getUserOptions().then((r) => setUsers(r.data || [])).catch(() => {});
  }, [clientId, loadList]);

  useEffect(() => {
    if (!linkedOccurrence || loading) return;
    const key = `${clientId}:${linkedOccurrence}:${linkedOrder}`;
    if (openedLink.current === key) return;
    const occurrence = occurrences.find(item => Number(item.id) === linkedOccurrence);
    if (!occurrence) return;
    openedLink.current = key;
    void openOccurrence(occurrence, linkedOrder);
  }, [clientId, linkedOccurrence, linkedOrder, occurrences, loading]);

  const openOccurrence = async (occ: { id: number; contract_id: string }, orderId?: number) => {
    const contractId = occ.contract_id;
    setActiveContractId(contractId);
    setLoading(true);
    try {
      const [occRes, sos] = await Promise.all([
        getOccurrence(contractId, occ.id),
        getOccurrenceServiceOrders(occ.id),
      ]);
      await loadContractData(contractId);
      setSelectedOcc(occRes.data);
      setResolution(occRes.data.resolution || '');
      setServiceOrders(sos.data);
      const hasOrder = orderId && sos.data.some((order: { id: number }) => Number(order.id) === orderId);
      setOccSubTab(hasOrder ? 'os' : 'occurrence');
      setView('occurrence');
      if (hasOrder) await openServiceOrder(orderId, occ.id);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao carregar ocorrência');
    }
    setLoading(false);
  };

  const openServiceOrder = async (soId: number, occurrenceId = selectedOcc?.id) => {
    if (!occurrenceId) return;
    setLoading(true);
    try {
      const r = await getOccurrenceServiceOrder(occurrenceId, soId);
      const so = r.data;
      setSelectedSo(so);
      setGeoSuccessNotice('');
      setGeoNotice('');
      setSoForm({
        reason: resolveOsReason(so.reason),
        complaint: so.complaint || '',
        technicianId: so.technician_id || '',
        scheduledAt: toDatetimeLocalInput(so.scheduled_at),
        vehicle: so.vehicle || '',
        vehicleKm: so.vehicle_km || '',
        entryTime: so.entry_time || '',
        exitTime: so.exit_time || '',
        techObservation: so.tech_observation || '',
        clientObservation: so.client_observation || '',
        status: so.status,
        servicesDone: { ...DEFAULT_SERVICES_DONE, ...(so.services_done || {}) },
        equipment: so.equipment || [],
      });
      setView('os');
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao carregar OS');
    }
    setLoading(false);
  };

  const handleCreateOccurrence = async () => {
    if (!newOcc.contractId) return alert('Selecione o contrato');
    if (!newOcc.category) return alert('Selecione o tipo de ocorrência');
    if (!newOcc.sector) return alert('Selecione o setor');
    if (!newOcc.responsibleUserId) return alert('Selecione o usuário responsável');
    if (!newOcc.title.trim() || !newOcc.description.trim()) return alert('Preencha título e relato');
    setSaving(true);
    try {
      await createOccurrence(newOcc.contractId, {
        title: newOcc.title,
        description: newOcc.description,
        type: newOcc.type,
        category: newOcc.category,
        sector: newOcc.sector,
        responsibleUserId: Number(newOcc.responsibleUserId),
      });
      setShowNewOcc(false);
      setNewOcc({
        ...emptyOcc,
        contractId: contracts[0]?.id || '',
      });
      await loadList();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao criar ocorrência');
    }
    setSaving(false);
  };

  const handleCloseOccurrence = async () => {
    if (!selectedOcc || !activeContractId) return;
    setSaving(true);
    try {
      const saved = await updateOccurrence(activeContractId, selectedOcc.id, {
        status: 'closed',
        resolution,
      });
      alert(saved.data?.message || 'Ocorrência encerrada. As ordens de serviço abertas também foram encerradas.');
      await openOccurrence({ id: selectedOcc.id, contract_id: activeContractId });
      await loadList();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro');
    }
    setSaving(false);
  };

  const handleCreateOs = async () => {
    if (!selectedOcc || !activeContractId || !newOs.reason) return;
    setSaving(true);
    try {
      const r = await createOccurrenceServiceOrder(selectedOcc.id, {
        contractId: activeContractId,
        reason: newOs.reason,
        complaint: newOs.complaint || undefined,
        technicianId: isTechnician ? user?.id : newOs.technicianId || undefined,
        scheduledAt: newOs.scheduledAt || undefined,
        vehicle: newOs.vehicle || undefined,
        vehicleKm: newOs.vehicleKm || undefined,
      });
      setShowNewOs(false);
      setOccSubTab('os');
      await openOccurrence({ id: selectedOcc.id, contract_id: activeContractId });
      if (r.data?.id) {
        await openServiceOrder(r.data.id);
      }
    } catch (e: any) {
      const msg = e.response?.data?.message;
      const detail = Array.isArray(msg) ? msg.join(', ') : msg;
      alert(detail || 'Erro ao criar OS. Verifique se a migration foi executada no servidor.');
    }
    setSaving(false);
  };

  const handleSaveOs = async () => {
    if (!selectedOcc || !selectedSo || !soForm) return;
    setSaving(true);
    setGeoSuccessNotice('');
    setGeoNotice('');
    try {
      const payload: Record<string, unknown> = {
        reason: soForm.reason,
        complaint: soForm.complaint,
        technicianId: isTechnician ? user?.id : soForm.technicianId || undefined,
        scheduledAt: soForm.scheduledAt || undefined,
        vehicle: soForm.vehicle,
        vehicleKm: soForm.vehicleKm,
        entryTime: soForm.entryTime || undefined,
        exitTime: soForm.exitTime || undefined,
        techObservation: soForm.techObservation,
        clientObservation: soForm.clientObservation,
        status: soForm.status,
        servicesDone: soForm.servicesDone,
        equipment: soForm.equipment,
      };

      if (selectedSo.status !== 'closed' && soForm.status === 'closed') {
        const geo = await captureInstallGeoPosition(5000);
        if (geo.latitude != null && geo.longitude != null) {
          payload.completionLatitude = geo.latitude;
          payload.completionLongitude = geo.longitude;
          if (geo.succeeded) {
            setGeoSuccessNotice('Localizacao de conclusao capturada com sucesso');
          }
        } else {
          setGeoNotice('Localizacao de conclusao nao capturada. A OS sera fechada sem coordenadas.');
        }
      }

      const saved = await updateOccurrenceServiceOrder(selectedOcc.id, selectedSo.id, payload);
      if (saved.data?.occurrenceClosed) {
        setSelectedOcc({ ...selectedOcc, status: 'closed' });
      }
      await openServiceOrder(selectedSo.id);
      alert(saved.data?.message || 'OS salva');
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao salvar OS');
    }
    setSaving(false);
  };

  const handlePrintOs = async () => {
    if (!selectedOcc || !selectedSo) return;
    try {
      const r = await getOccurrenceServiceOrderPdfData(selectedOcc.id, selectedSo.id);
      openServiceOrderPrint(r.data);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao gerar impressão');
    }
  };

  const handlePrintOccurrenceOs = async (occ: { id: number; service_orders_count?: number }) => {
    if (!(occ.service_orders_count ?? 0)) return;
    setPrintingId(occ.id);
    try {
      const sos = await getOccurrenceServiceOrders(occ.id);
      const list = Array.isArray(sos.data) ? sos.data : [];
      const latest = list[0];
      if (!latest?.id) {
        alert('Esta ocorrência não tem ordem de serviço.');
        return;
      }
      const r = await getOccurrenceServiceOrderPdfData(occ.id, latest.id);
      openServiceOrderPrint(r.data);
    } catch (e: any) {
      alert(e.response?.data?.message || 'Erro ao gerar impressão');
    } finally {
      setPrintingId(null);
    }
  };

  const inp = 'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm';

  const newOccurrenceModal = showNewOcc ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-lg w-full border shadow-xl max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-semibold mb-1">Nova Ocorrência</h3>
        {clientName && <p className="text-sm text-gray-500 mb-4">{clientName}</p>}
        <div className="space-y-4">
          <div>
            <label className="block text-sm mb-1">Contrato *</label>
            <select
              value={newOcc.contractId}
              onChange={(e) => setNewOcc({ ...newOcc, contractId: e.target.value })}
              className={inp}
            >
              <option value="">Selecionar contrato</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.plan_name || 'Contrato'} — {CONTRACT_STATUS[c.status] || c.status}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="text-sm font-medium mb-2">Tipo</p>
            <label className="flex items-center gap-2 mb-1"><input type="radio" checked={newOcc.type === 'remote'} onChange={() => setNewOcc({ ...newOcc, type: 'remote' })} /> Remota (sem visita)</label>
            <label className="flex items-center gap-2"><input type="radio" checked={newOcc.type === 'presential'} onChange={() => setNewOcc({ ...newOcc, type: 'presential' })} /> Presencial (pode abrir OS)</label>
          </div>
          <div>
            <label className="block text-sm mb-1">Tipo de ocorrência *</label>
            <select value={newOcc.category} onChange={(e) => setNewOcc({ ...newOcc, category: e.target.value })} className={inp}>
              <option value="">Selecionar</option>
              {OCCURRENCE_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm mb-1">Setor *</label>
            <select value={newOcc.sector} onChange={(e) => setNewOcc({ ...newOcc, sector: e.target.value })} className={inp}>
              <option value="">Selecionar</option>
              {OCCURRENCE_SECTORS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm mb-1">Usuário responsável *</label>
            <select value={newOcc.responsibleUserId} onChange={(e) => setNewOcc({ ...newOcc, responsibleUserId: e.target.value })} className={inp}>
              <option value="">Selecionar</option>
              {users.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
          <div><label className="block text-sm mb-1">Título *</label><input value={newOcc.title} onChange={(e) => setNewOcc({ ...newOcc, title: e.target.value })} className={inp} /></div>
          <div><label className="block text-sm mb-1">Relato *</label><textarea value={newOcc.description} onChange={(e) => setNewOcc({ ...newOcc, description: e.target.value })} rows={4} className={inp} /></div>
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <button type="button" onClick={() => setShowNewOcc(false)} className="px-4 py-2 border rounded-lg text-sm">Cancelar</button>
          <button type="button" onClick={handleCreateOccurrence} disabled={saving} className="px-4 py-2 bg-[#DC2626] text-white rounded-lg text-sm disabled:opacity-50">{saving ? 'Salvando...' : 'Cadastrar'}</button>
        </div>
      </div>
    </div>
  ) : null;

  const newOsModal = showNewOs && selectedOcc ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-[#111111] rounded-xl p-6 max-w-lg w-full border shadow-xl max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-semibold mb-4">Abrir Ordem de Serviço</h3>
        {contractData && (
          <div className="text-xs text-gray-500 mb-4 space-y-1 border-b pb-3">
            <p>Cliente: {contractData.client_name} · Plano: {contractData.plan_name}</p>
            <p>Login: {contractData.pppoe_username} · NAS: {contractData.nas_name || '—'}</p>
          </div>
        )}
        <div className="space-y-3">
          <div><label className="block text-sm mb-1">Motivo *</label>
            <select value={resolveOsReason(newOs.reason)} onChange={(e) => setNewOs({ ...newOs, reason: e.target.value })} className={inp}>
              {OS_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select></div>
          <div><label className="block text-sm mb-1">Reclamação</label>
            <textarea value={newOs.complaint} onChange={(e) => setNewOs({ ...newOs, complaint: e.target.value })} rows={3} className={inp} /></div>
          <div><label className="block text-sm mb-1">Técnico</label>
            {isTechnician ? (
              <input value={user?.name || ''} disabled className={inp} />
            ) : (
            <select value={newOs.technicianId} onChange={(e) => setNewOs({ ...newOs, technicianId: e.target.value })} className={inp}>
              <option value="">Selecione...</option>
              {technicians.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            )}</div>
          <div><label className="block text-sm mb-1">Agendamento</label>
            <input type="datetime-local" value={newOs.scheduledAt} onChange={(e) => setNewOs({ ...newOs, scheduledAt: e.target.value })} className={inp} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-sm mb-1">Veículo</label><input value={newOs.vehicle} onChange={(e) => setNewOs({ ...newOs, vehicle: e.target.value })} className={inp} /></div>
            <div><label className="block text-sm mb-1">KM</label><input value={newOs.vehicleKm} onChange={(e) => setNewOs({ ...newOs, vehicleKm: e.target.value })} className={inp} /></div>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <button type="button" onClick={() => setShowNewOs(false)} className="px-4 py-2 border rounded-lg text-sm">Cancelar</button>
          <button type="button" onClick={handleCreateOs} disabled={saving} className="px-4 py-2 bg-[#DC2626] text-white rounded-lg text-sm disabled:opacity-50">{saving ? 'Abrindo...' : 'Abrir OS'}</button>
        </div>
      </div>
    </div>
  ) : null;

  if (view === 'os' && selectedSo && soForm && contractData) {
    return (
      <>
      <div className="space-y-4 text-sm">
        <button type="button" onClick={() => setView('occurrence')} className="flex items-center gap-1 text-gray-500 hover:text-gray-700">
          <ArrowLeft size={16} /> Voltar à ocorrência
        </button>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">OS #{selectedSo.number}</h2>
          <div className="flex gap-2">
            <button type="button" onClick={handlePrintOs} className="flex items-center gap-1 px-3 py-2 border rounded-lg text-sm"><Printer size={14} /> Imprimir PDF</button>
            {canEditOs && (
            <button type="button" onClick={handleSaveOs} disabled={saving} className="px-4 py-2 bg-[#DC2626] text-white rounded-lg text-sm disabled:opacity-50">Salvar OS</button>
            )}
          </div>
        </div>
        {geoSuccessNotice && (
          <div className="flex items-center gap-2 rounded-lg border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm text-green-400">
            <CheckCircle2 size={16} />
            {geoSuccessNotice}
          </div>
        )}
        {geoNotice && (
          <p className="text-xs text-amber-500/90">{geoNotice}</p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 provix-card">
          <div><label className="block text-gray-500 mb-1">Motivo</label>
            <select value={resolveOsReason(soForm.reason)} onChange={(e) => setSoForm({ ...soForm, reason: e.target.value })} className={inp}>
              {OS_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select></div>
          <div><label className="block text-gray-500 mb-1">Status</label>
            <select value={soForm.status} onChange={(e) => setSoForm({ ...soForm, status: e.target.value })} className={inp}>
              <option value="open">Aberta</option>
              <option value="in_progress">Em andamento</option>
              <option value="closed">Fechada</option>
            </select></div>
          {selectedSo.completion_latitude != null && selectedSo.completion_longitude != null && (
            <div className="md:col-span-2">
              <a
                href={`https://www.google.com/maps?q=${selectedSo.completion_latitude},${selectedSo.completion_longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-[#DC2626] hover:underline"
              >
                Ver localizacao da conclusao no mapa
              </a>
            </div>
          )}
          <div className="md:col-span-2"><label className="block text-gray-500 mb-1">Reclamação</label>
            <textarea value={soForm.complaint} onChange={(e) => setSoForm({ ...soForm, complaint: e.target.value })} rows={3} className={inp} /></div>
          <div><label className="block text-gray-500 mb-1">Técnico</label>
            {isTechnician ? (
              <input value={user?.name || selectedSo.technician_name || ''} disabled className={inp} />
            ) : (
            <select value={soForm.technicianId} onChange={(e) => setSoForm({ ...soForm, technicianId: e.target.value })} className={inp}>
              <option value="">Selecione...</option>
              {technicians.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            )}</div>
          <div><label className="block text-gray-500 mb-1">Agendamento</label>
            <input type="datetime-local" value={soForm.scheduledAt} onChange={(e) => setSoForm({ ...soForm, scheduledAt: e.target.value })} className={inp} /></div>
          <div><label className="block text-gray-500 mb-1">Veículo</label>
            <input value={soForm.vehicle} onChange={(e) => setSoForm({ ...soForm, vehicle: e.target.value })} className={inp} /></div>
          <div><label className="block text-gray-500 mb-1">KM</label>
            <input value={soForm.vehicleKm} onChange={(e) => setSoForm({ ...soForm, vehicleKm: e.target.value })} className={inp} /></div>
          <div><label className="block text-gray-500 mb-1">Entrada</label>
            <input type="time" value={soForm.entryTime} onChange={(e) => setSoForm({ ...soForm, entryTime: e.target.value })} className={inp} /></div>
          <div><label className="block text-gray-500 mb-1">Saída</label>
            <input type="time" value={soForm.exitTime} onChange={(e) => setSoForm({ ...soForm, exitTime: e.target.value })} className={inp} /></div>
        </div>
        <div className="provix-card">
          <h3 className="provix-card-title">Serviços executados</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {Object.entries(DEFAULT_SERVICES_DONE).map(([key]) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!soForm.servicesDone[key]} onChange={(e) => setSoForm({
                  ...soForm,
                  servicesDone: { ...soForm.servicesDone, [key]: e.target.checked },
                })} />
                {key.replace(/_/g, ' ')}
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="provix-card">
            <label className="block text-gray-500 mb-1">Observação do técnico</label>
            <textarea value={soForm.techObservation} onChange={(e) => setSoForm({ ...soForm, techObservation: e.target.value })} rows={4} className={inp} />
          </div>
          <div className="provix-card">
            <label className="block text-gray-500 mb-1">Observação do cliente</label>
            <textarea value={soForm.clientObservation} onChange={(e) => setSoForm({ ...soForm, clientObservation: e.target.value })} rows={4} className={inp} />
          </div>
        </div>
        <div className="provix-card text-xs text-gray-500">
          Cliente: {contractData.client_name} · Plano: {contractData.plan_name} · Login: {contractData.pppoe_username}
        </div>
      </div>
      {newOsModal}
      </>
    );
  }

  if (view === 'occurrence' && selectedOcc) {
    return (
      <>
      <div className="space-y-4 text-sm">
        <button type="button" onClick={() => { setView('list'); setSelectedOcc(null); }} className="flex items-center gap-1 text-gray-500 hover:text-gray-700">
          <ArrowLeft size={16} /> Voltar
        </button>
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-bold">Ocorrência #{selectedOcc.number}</h2>
          <OccurrenceStatusBadge status={selectedOcc.status} />
        </div>
        <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
          <button type="button" onClick={() => setOccSubTab('occurrence')} className={`px-3 py-2 border-b-2 -mb-px ${occSubTab === 'occurrence' ? 'border-[#DC2626] text-[#DC2626]' : 'border-transparent text-gray-500'}`}>Ocorrência</button>
          <button type="button" onClick={() => setOccSubTab('os')} className={`px-3 py-2 border-b-2 -mb-px ${occSubTab === 'os' ? 'border-[#DC2626] text-[#DC2626]' : 'border-transparent text-gray-500'}`}>Ordem de Serviço</button>
        </div>
        {occSubTab === 'occurrence' && (
          <div className="provix-card space-y-4">
            {contractData && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm border-b pb-4">
                <p><span className="text-gray-500">Cliente:</span> {contractData.client_name}</p>
                <p><span className="text-gray-500">Plano:</span> {contractData.plan_name}</p>
                <p><span className="text-gray-500">Login PPPoE:</span> <span className="font-mono">{contractData.pppoe_username}</span></p>
                <p><span className="text-gray-500">NAS:</span> {contractData.nas_name || '—'}</p>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <p><span className="text-gray-500 block">Tipo de ocorrência</span>{occurrenceCategoryLabel(selectedOcc.occurrence_category) || '—'}</p>
              <p><span className="text-gray-500 block">Setor</span>{occurrenceSectorLabel(selectedOcc.sector) || '—'}</p>
              <p><span className="text-gray-500 block">Usuário responsável</span>{selectedOcc.responsible_user_name || '—'}</p>
            </div>
            <div><span className="text-gray-500 block">Título</span><p className="font-medium">{selectedOcc.title}</p></div>
            <div><span className="text-gray-500 block">Relato</span><p className="whitespace-pre-wrap">{selectedOcc.description}</p></div>
            {selectedOcc.status !== 'closed' && canEditOs && (
              <>
                <div><label className="text-gray-500 block mb-1">Resolução</label>
                  <textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={3} className={inp} /></div>
                <p className="text-xs text-gray-500">Encerrar a ocorrência também encerra as OS abertas desta ocorrência.</p>
                <button type="button" onClick={handleCloseOccurrence} disabled={saving} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm disabled:opacity-50">Fechar ocorrência e OS</button>
              </>
            )}
            {selectedOcc.resolution && <div><span className="text-gray-500 block">Resolução registrada</span><p>{selectedOcc.resolution}</p></div>}
          </div>
        )}
        {occSubTab === 'os' && (
          <div className="provix-card">
            <div className="flex justify-between mb-4">
              <h3 className="provix-card-title mb-0">Ordens de Serviço</h3>
              {canCreateOs && (
              <button type="button" onClick={() => setShowNewOs(true)} className="flex items-center gap-1 text-sm text-[#DC2626]"><Plus size={14} /> Abrir OS</button>
              )}
            </div>
            {serviceOrders.length === 0 ? (
              <p className="text-gray-500 text-center py-6">
                Nenhuma OS vinculada. Clique em &quot;+ Abrir OS&quot; para enviar equipe técnica.
              </p>
            ) : (
              <div className="space-y-2">
                {serviceOrders.map((so: any) => (
                  <div key={so.id} className="flex items-center justify-between p-3 border rounded-lg">
                    <div>
                      <span className="font-medium">OS #{so.number}</span>
                      <span className="text-gray-500 mx-2">·</span>
                      <span>{so.reason}</span>
                      {so.technician_name && <span className="text-gray-500 text-xs block">Técnico: {so.technician_name}</span>}
                    </div>
                    <button type="button" onClick={() => openServiceOrder(so.id)} className="text-sm text-[#DC2626] hover:underline">Ver OS →</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {newOccurrenceModal}
      {newOsModal}
      </>
    );
  }

  return (
    <>
    <div className="space-y-4">
      <div className="provix-table-wrap">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07]">
          <div className="flex items-center gap-2">
            <h3 className="text-[15px] font-bold text-gray-900 dark:text-white">
              Ocorrências{clientName ? ` — ${clientName}` : ''}
            </h3>
            <span className="rounded-full bg-[#F5F6F8] px-2.5 py-0.5 text-xs font-semibold text-gray-600 tabular-nums dark:bg-white/[0.08] dark:text-white/75">
              {occurrences.length}
            </span>
          </div>
          {canCreateOs && (
            <button
              type="button"
              onClick={() => {
                setNewOcc({
                  ...emptyOcc,
                  contractId: contracts[0]?.id || '',
                });
                setShowNewOcc(true);
              }}
              disabled={contracts.length === 0}
              className="btn-primary !px-4 !py-2 !text-xs font-semibold disabled:opacity-50"
            >
              <Plus size={14} /> Nova Ocorrência
            </button>
          )}
        </div>
        {contracts.length === 0 && (
          <p className="px-5 pt-4 text-xs font-medium text-amber-600 dark:text-amber-400">
            Cadastre um contrato antes de registrar ocorrências.
          </p>
        )}
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="animate-spin text-gray-400" />
          </div>
        ) : occurrences.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-gray-400">
            Nenhuma ocorrência registrada para este cliente.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="provix-table">
              <thead>
                <tr>
                  <th className="!pl-5">Número</th>
                  <th>Contrato</th>
                  <th>Relato</th>
                  <th>Tipo</th>
                  <th>Status</th>
                  <th>OS</th>
                  <th>Abertura</th>
                  <th className="!pr-5 !text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {occurrences.map((o: any) => (
                  <tr key={o.id}>
                    <td className="!pl-5 font-mono text-xs text-gray-500">#{o.number}</td>
                    <td className="text-xs font-medium text-gray-800 dark:text-white/85">
                      {o.plan_name || '—'}
                    </td>
                    <td className="max-w-sm">
                      {o.title ? (
                        <p className="text-xs font-semibold leading-snug text-gray-900 dark:text-white">
                          {o.title}
                        </p>
                      ) : null}
                      <p
                        className="line-clamp-2 whitespace-pre-wrap text-xs text-gray-500 dark:text-white/55"
                        title={o.description || undefined}
                      >
                        {o.description || '—'}
                      </p>
                    </td>
                    <td>
                      <p className="text-xs font-medium text-gray-800 dark:text-white/85">
                        {occurrenceCategoryLabel(o.occurrence_category) || '—'}
                      </p>
                      <p className="text-[11px] text-gray-400">
                        {o.type === 'remote' ? 'Remota' : 'Presencial'}
                      </p>
                    </td>
                    <td>
                      <OccurrenceStatusBadge status={o.status} />
                    </td>
                    <td className="text-xs font-semibold tabular-nums">
                      {o.service_orders_count ?? 0}
                    </td>
                    <td className="whitespace-nowrap text-xs text-gray-500 tabular-nums dark:text-white/55">
                      {o.opened_at ? new Date(o.opened_at).toLocaleString('pt-BR') : '—'}
                    </td>
                    <td className="!pr-5">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openOccurrence(o)}
                          className="btn-neutral !px-3 !py-1 !text-xs font-semibold"
                        >
                          Ver
                        </button>
                        {(o.service_orders_count ?? 0) > 0 && (
                          <button
                            type="button"
                            title="Imprimir ordem de serviço"
                            aria-label="Imprimir ordem de serviço"
                            disabled={printingId === o.id}
                            onClick={() => handlePrintOccurrenceOs(o)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-[#F3F4F6] hover:text-gray-900 disabled:opacity-50 dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white"
                          >
                            {printingId === o.id ? (
                              <Loader2 size={15} className="animate-spin" />
                            ) : (
                              <Printer size={15} />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {newOccurrenceModal}
      {newOsModal}
    </div>
    </>
  );
}
