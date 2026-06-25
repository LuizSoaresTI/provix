'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Package, ScanLine, XCircle } from 'lucide-react';
import StockTombamentoQrLabel from './StockTombamentoQrLabel';
import api from '@/lib/api';
import { extractError } from '@/lib/company-finance-utils';
import {
  actionNeedsContract,
  actionNeedsLocation,
  actionNeedsTechnician,
  executeStockAction,
  getStockItemByTombamento,
  getStockLocations,
  STOCK_ITEM_STATUS_LABELS,
  type StockItemAction,
  type StockItemScanData,
  isActiveFlag,
} from '@/lib/stock-api';
import { getContracts } from '@/lib/isp-api';
import { captureInstallGeoPosition } from '@/lib/stock-install-geo.util';
import { useStockPermission } from '@/hooks/useStockPermission';
import { hasInstallGeo } from '@/lib/stock-geo-display.util';
import StockInstallationHistoryPanel from '@/components/stock/StockInstallationHistoryPanel';
import StockInstallGeoLink from '@/components/stock/StockInstallGeoLink';
import {
  StockFieldLabel,
  stockBtnPrimary,
  stockBtnSecondary,
  stockInputClass,
  stockSelectClass,
} from './StockUi';

type Technician = { id: number; name: string };
type ContractOption = {
  id: number;
  client_name?: string;
  pppoe_username?: string | null;
  status: string;
};
type LocationOption = { id: number; name: string; city: string | null };

type Props = {
  tombamentoCode?: string | null;
  onActionComplete?: () => void;
  onRetry?: () => void;
  compact?: boolean;
};

export default function StockItemScanPanel({
  tombamentoCode = null,
  onActionComplete,
  onRetry,
  compact = false,
}: Props) {
  const { canRunAction } = useStockPermission();
  const [data, setData] = useState<StockItemScanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedAction, setSelectedAction] = useState<StockItemAction | null>(null);
  const [destinationLocationId, setDestinationLocationId] = useState('');
  const [destinationTechnicianId, setDestinationTechnicianId] = useState('');
  const [contractId, setContractId] = useState('');
  const [notes, setNotes] = useState('');
  const [executing, setExecuting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [geoNotice, setGeoNotice] = useState('');
  const [geoSuccessNotice, setGeoSuccessNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [contracts, setContracts] = useState<ContractOption[]>([]);

  const loadItem = useCallback(async (options?: { preserveFeedback?: boolean }) => {
    if (!tombamentoCode) {
      setLoading(false);
      setData(null);
      setError('');
      setSuccessMsg('');
      setGeoNotice('');
      setGeoSuccessNotice('');
      setActionError('');
      setSelectedAction(null);
      return;
    }

    setLoading(true);
    setError('');
    if (!options?.preserveFeedback) {
      setSuccessMsg('');
      setGeoNotice('');
      setGeoSuccessNotice('');
    }
    setActionError('');
    setSelectedAction(null);

    try {
      const { data: itemData } = await getStockItemByTombamento(tombamentoCode);
      setData(itemData);
    } catch (err) {
      setData(null);
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }, [tombamentoCode]);

  useEffect(() => {
    loadItem();
  }, [loadItem]);

  useEffect(() => {
    getStockLocations()
      .then((r) =>
        setLocations((r.data || []).filter((l) => isActiveFlag(l.is_active))),
      )
      .catch(() => setLocations([]));

    api
      .get<Technician[]>('/isp/users/technicians')
      .then((r) => setTechnicians(r.data || []))
      .catch(() => setTechnicians([]));

    getContracts({ status: 'active', limit: 200 })
      .then((r) => setContracts(r.data?.data || []))
      .catch(() => setContracts([]));
  }, []);

  const resetActionForm = () => {
    setSelectedAction(null);
    setDestinationLocationId('');
    setDestinationTechnicianId('');
    setContractId('');
    setNotes('');
    setActionError('');
  };

  const handleConfirmAction = async () => {
    if (!data || !selectedAction) return;

    setExecuting(true);
    setActionError('');
    setSuccessMsg('');
    setGeoNotice('');
    setGeoSuccessNotice('');

    const payload: Parameters<typeof executeStockAction>[0] = {
      tombamento_code: data.item.tombamento_code,
      action: selectedAction,
      notes: notes.trim() || undefined,
      destination_location_id:
        actionNeedsLocation(selectedAction) && destinationLocationId
          ? Number(destinationLocationId)
          : undefined,
      destination_technician_id:
        actionNeedsTechnician(selectedAction) && destinationTechnicianId
          ? Number(destinationTechnicianId)
          : undefined,
      contract_id:
        actionNeedsContract(selectedAction) && contractId
          ? Number(contractId)
          : undefined,
    };

    if (selectedAction === 'instalar_cliente') {
      const geo = await captureInstallGeoPosition(5000);
      if (geo.latitude != null && geo.longitude != null) {
        payload.latitude = geo.latitude;
        payload.longitude = geo.longitude;
        if (geo.succeeded) {
          setGeoSuccessNotice('Localizacao capturada com sucesso.');
        }
      } else if (geo.warning) {
        setGeoNotice(geo.warning);
      }
    }

    try {
      await executeStockAction(payload);
      const label =
        data.actions.find((a) => a.key === selectedAction)?.label || 'Acao';
      setSuccessMsg(`${label} registrada com sucesso.`);
      resetActionForm();
      if (onActionComplete) {
        onActionComplete();
      } else {
        await loadItem({ preserveFeedback: true });
      }
    } catch (err) {
      setActionError(extractError(err));
      setGeoNotice('');
      setGeoSuccessNotice('');
    } finally {
      setExecuting(false);
    }
  };

  if (!tombamentoCode) {
    return (
      <div
        className={`rounded-xl border border-dashed border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-[#0a0a0a] ${
          compact ? 'p-6' : 'p-8'
        } text-center`}
      >
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#DC2626]/10">
          <ScanLine className="text-[#DC2626]" size={24} />
        </div>
        <p className="font-medium text-gray-800 dark:text-gray-100">Leitor aberto</p>
        <p className="mt-1 text-sm text-gray-500">
          Escaneie o QR Code com a camera, leitor USB/Bluetooth ou cole a URL no campo acima.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="animate-spin text-gray-400" size={28} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-center">
        <XCircle className="mx-auto mb-2 text-amber-400" size={32} />
        <p className="font-mono text-sm font-medium text-amber-200">{tombamentoCode}</p>
        <p className="mt-2 text-sm text-amber-100/90">{error}</p>
        <p className="mt-2 text-xs text-amber-200/70">
          O leitor esta funcionando — este codigo ainda nao possui item cadastrado no estoque.
        </p>
        {onRetry && (
          <button type="button" onClick={onRetry} className={`${stockBtnSecondary} mt-4`}>
            Nova leitura
          </button>
        )}
        {!onRetry && onActionComplete && (
          <button
            type="button"
            onClick={onActionComplete}
            className={`${stockBtnSecondary} mt-4`}
          >
            Nova leitura
          </button>
        )}
      </div>
    );
  }

  if (!data) return null;

  const statusLabel =
    STOCK_ITEM_STATUS_LABELS[data.item.status] || data.item.status;

  const permittedActions = data.actions.filter((action) =>
    canRunAction(action.key),
  );

  return (
    <div
      className={`rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#111111] ${
        compact ? 'p-4' : 'p-6'
      }`}
    >
      <div className="mb-4 flex items-start gap-3">
        <div className="rounded-lg bg-[#DC2626]/10 p-2">
          <Package className="text-[#DC2626]" size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">{data.product?.name || 'Produto'}</h2>
          <p className="font-mono text-sm text-gray-500">{data.item.tombamento_code}</p>
        </div>
        <span className="rounded-full bg-blue-500/15 px-2.5 py-0.5 text-xs font-medium text-blue-400">
          {statusLabel}
        </span>
      </div>

      <dl className="mb-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-gray-500">Numero de serie</dt>
          <dd className="font-medium">{data.item.serial_number || '-'}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Categoria</dt>
          <dd className="font-medium">{data.product?.category || '-'}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Local atual</dt>
          <dd className="font-medium">
            {data.current_location
              ? `${data.current_location.name}${data.current_location.city ? ` (${data.current_location.city})` : ''}`
              : '-'}
          </dd>
        </div>
        <div>
          <dt className="text-gray-500">Tecnico atual</dt>
          <dd className="font-medium">{data.current_technician?.name || '-'}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-gray-500">Contrato / cliente</dt>
          <dd className="font-medium">
            {data.current_contract
              ? `#${data.current_contract.contract_id} — ${data.current_contract.client_name}${
                  data.current_contract.pppoe_username
                    ? ` (${data.current_contract.pppoe_username})`
                    : ''
                }`
              : '-'}
          </dd>
        </div>
        {data.ultimo_cliente &&
          hasInstallGeo(
            data.ultimo_cliente.install_latitude,
            data.ultimo_cliente.install_longitude,
          ) && (
            <div className="sm:col-span-2">
              <dt className="text-gray-500">Localizacao da instalacao atual</dt>
              <dd>
                <StockInstallGeoLink
                  latitude={data.ultimo_cliente.install_latitude}
                  longitude={data.ultimo_cliente.install_longitude}
                />
              </dd>
            </div>
          )}
      </dl>

      {(data.installation_history?.length ?? 0) > 0 && (
        <StockInstallationHistoryPanel
          episodes={data.installation_history!}
          compact={compact}
        />
      )}

      <div className="mb-4">
        <p className="mb-2 text-sm font-medium text-gray-600 dark:text-gray-300">
          Etiqueta de tombamento
        </p>
        <div className="max-w-xs">
          <StockTombamentoQrLabel
            itemId={data.item.id}
            tombamentoCode={data.item.tombamento_code}
            productName={data.product?.name}
            serialNumber={data.item.serial_number}
            compact
          />
        </div>
      </div>

      {successMsg && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm text-green-400">
          <CheckCircle2 size={16} />
          {successMsg}
        </div>
      )}

      {geoSuccessNotice && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm text-green-400">
          <CheckCircle2 size={16} />
          {geoSuccessNotice}
        </div>
      )}

      {geoNotice && (
        <p className="mb-4 text-xs text-amber-500/90">{geoNotice}</p>
      )}

      {actionError && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {actionError}
        </div>
      )}

      {!selectedAction ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-600 dark:text-gray-300">
            Acoes disponiveis
          </p>
          {permittedActions.length === 0 ? (
            <p className="text-sm text-gray-500">Nenhuma acao disponivel para este status.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {permittedActions.map((action) => (
                <button
                  key={action.key}
                  type="button"
                  onClick={() => {
                    setSelectedAction(action.key);
                    setActionError('');
                    setSuccessMsg('');
                  }}
                  className={stockBtnPrimary}
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-lg border border-gray-200 p-4 dark:border-gray-800">
          <p className="text-sm font-medium">
            Confirmar: {data.actions.find((a) => a.key === selectedAction)?.label}
          </p>

          {actionNeedsLocation(selectedAction) && (
            <div>
              <StockFieldLabel>Local de destino *</StockFieldLabel>
              <select
                value={destinationLocationId}
                onChange={(e) => setDestinationLocationId(e.target.value)}
                className={stockSelectClass}
                required
              >
                <option value="">Selecione o local</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                    {loc.city ? ` — ${loc.city}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {actionNeedsTechnician(selectedAction) && (
            <div>
              <StockFieldLabel>Tecnico de destino *</StockFieldLabel>
              <select
                value={destinationTechnicianId}
                onChange={(e) => setDestinationTechnicianId(e.target.value)}
                className={stockSelectClass}
                required
              >
                <option value="">Selecione o tecnico</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {actionNeedsContract(selectedAction) && (
            <div>
              <StockFieldLabel>Contrato do cliente *</StockFieldLabel>
              <select
                value={contractId}
                onChange={(e) => setContractId(e.target.value)}
                className={stockSelectClass}
                required
              >
                <option value="">Selecione o contrato</option>
                {contracts.map((contract) => (
                  <option key={contract.id} value={contract.id}>
                    #{contract.id} — {contract.client_name || 'Cliente'}
                    {contract.pppoe_username ? ` (${contract.pppoe_username})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <StockFieldLabel>Observacoes</StockFieldLabel>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className={stockInputClass}
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleConfirmAction}
              disabled={
                executing ||
                (actionNeedsLocation(selectedAction) && !destinationLocationId) ||
                (actionNeedsTechnician(selectedAction) && !destinationTechnicianId) ||
                (actionNeedsContract(selectedAction) && !contractId)
              }
              className={stockBtnPrimary}
            >
              {executing && <Loader2 size={14} className="animate-spin" />}
              Confirmar
            </button>
            <button
              type="button"
              onClick={resetActionForm}
              disabled={executing}
              className={stockBtnSecondary}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
