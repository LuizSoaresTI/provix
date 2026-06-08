'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  getAuthorizedOnus,
  getAuthorizedOnuReport,
  getOlts,
  removeAuthorizedOnu,
  updateAuthorizedOnu,
} from '@/lib/olt-api';

type AuthorizedOnuRow = {
  id: number;
  sn_onu: string;
  olt_name: string;
  olt_model?: string;
  vlan?: number;
  slot?: number;
  port?: number;
  ont_id?: number;
  lineprofile?: string;
  srvprofile?: string;
  template_name?: string;
  provisioned_at: string;
  client_name?: string;
  contract_id?: number;
};

type ReportData = {
  onu: AuthorizedOnuRow & {
    client_document?: string;
    pppoe_username?: string;
    contract_status?: string;
    plan_name?: string;
    download_speed?: number;
    upload_speed?: number;
  };
  logs: { action: string; user_name: string; created_at: string }[];
  sessions: {
    ip_address?: string;
    connected_at: string;
    disconnected_at?: string;
    duration_seconds?: number;
  }[];
};

function formatDateTime(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(seconds?: number | null) {
  if (seconds == null) return '-';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

const btnAlterar: React.CSSProperties = {
  background: '#fefce8',
  color: '#ca8a04',
  border: '0.5px solid #fde047',
  borderRadius: '6px',
  padding: '5px 12px',
  fontSize: '12px',
  cursor: 'pointer',
};

const btnExcluir: React.CSSProperties = {
  background: '#fef2f2',
  color: '#DC2626',
  border: '0.5px solid #fca5a5',
  borderRadius: '6px',
  padding: '5px 12px',
  fontSize: '12px',
  cursor: 'pointer',
};

const btnAutorizada: React.CSSProperties = {
  background: '#dcfce7',
  color: '#16a34a',
  border: '0.5px solid #86efac',
  borderRadius: '6px',
  padding: '5px 12px',
  fontSize: '12px',
  cursor: 'pointer',
};

type Props = {
  initialFilterOlt?: string;
};

export default function AuthorizedOnusSection({ initialFilterOlt = '' }: Props) {
  const [onus, setOnus] = useState<AuthorizedOnuRow[]>([]);
  const [olts, setOlts] = useState<{ id: number; name: string }[]>([]);
  const [filterOlt, setFilterOlt] = useState(initialFilterOlt);
  const [loading, setLoading] = useState(true);
  const [editRow, setEditRow] = useState<AuthorizedOnuRow | null>(null);
  const [deleteRow, setDeleteRow] = useState<AuthorizedOnuRow | null>(null);
  const [reportData, setReportData] = useState<ReportData | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [editForm, setEditForm] = useState({
    vlan: '',
    slot: '',
    port: '',
    ont_id: '',
    lineprofile: '',
    srvprofile: '',
  });

  useEffect(() => {
    setFilterOlt(initialFilterOlt);
  }, [initialFilterOlt]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const oltId = filterOlt ? parseInt(filterOlt, 10) : undefined;
      const [onuRes, oltRes] = await Promise.all([
        getAuthorizedOnus(oltId),
        getOlts(),
      ]);
      setOnus(Array.isArray(onuRes.data) ? onuRes.data : []);
      setOlts(Array.isArray(oltRes.data) ? oltRes.data.filter((o: { active: number }) => o.active) : []);
    } catch {
      setOnus([]);
    } finally {
      setLoading(false);
    }
  }, [filterOlt]);

  useEffect(() => {
    load();
  }, [load]);

  const openEdit = (row: AuthorizedOnuRow) => {
    setEditRow(row);
    setEditForm({
      vlan: row.vlan != null ? String(row.vlan) : '',
      slot: row.slot != null ? String(row.slot) : '',
      port: row.port != null ? String(row.port) : '',
      ont_id: row.ont_id != null ? String(row.ont_id) : '',
      lineprofile: row.lineprofile || '',
      srvprofile: row.srvprofile || '',
    });
  };

  const handleSaveEdit = async () => {
    if (!editRow) return;
    setSaving(true);
    try {
      await updateAuthorizedOnu(editRow.id, {
        vlan: editForm.vlan ? parseInt(editForm.vlan, 10) : null,
        slot: editForm.slot ? parseInt(editForm.slot, 10) : null,
        port: editForm.port ? parseInt(editForm.port, 10) : null,
        ont_id: editForm.ont_id ? parseInt(editForm.ont_id, 10) : null,
        lineprofile: editForm.lineprofile || null,
        srvprofile: editForm.srvprofile || null,
      });
      setEditRow(null);
      await load();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      alert(err.response?.data?.message || 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteRow) return;
    setDeleting(true);
    try {
      await removeAuthorizedOnu(deleteRow.id);
      setDeleteRow(null);
      await load();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      alert(err.response?.data?.message || 'Erro ao excluir');
    } finally {
      setDeleting(false);
    }
  };

  const openReport = async (id: number) => {
    setReportLoading(true);
    setReportData(null);
    try {
      const { data } = await getAuthorizedOnuReport(id);
      setReportData(data);
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      alert(err.response?.data?.message || 'Erro ao carregar relatorio');
    } finally {
      setReportLoading(false);
    }
  };

  return (
    <>
      <div className="mb-4">
        <label className="text-sm text-gray-500 mr-2">Filtrar por OLT:</label>
        <select
          className="border rounded-lg px-3 py-1.5 text-sm dark:bg-[#0a0a0a] dark:border-gray-700"
          value={filterOlt}
          onChange={(e) => setFilterOlt(e.target.value)}
        >
          <option value="">Todas</option>
          {olts.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="animate-spin text-gray-400" />
          </div>
        ) : onus.length === 0 ? (
          <p className="text-center text-gray-500 py-12">Nenhuma ONU autorizada registrada</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-left text-gray-500">
                  <th className="p-3">SN ONU</th>
                  <th className="p-3">OLT</th>
                  <th className="p-3">VLAN</th>
                  <th className="p-3">Slot/Port</th>
                  <th className="p-3">Cliente</th>
                  <th className="p-3">Provisionado em</th>
                  <th className="p-3 text-right">Acoes</th>
                </tr>
              </thead>
              <tbody>
                {onus.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-gray-100 dark:border-gray-800 last:border-0"
                  >
                    <td className="p-3 font-mono text-xs">{row.sn_onu}</td>
                    <td className="p-3">{row.olt_name}</td>
                    <td className="p-3">{row.vlan ?? '-'}</td>
                    <td className="p-3">
                      {row.slot ?? 0}/{row.port ?? '-'}
                    </td>
                    <td className="p-3">{row.client_name || '-'}</td>
                    <td className="p-3">{formatDateTime(row.provisioned_at)}</td>
                    <td className="p-3 text-right space-x-1 whitespace-nowrap">
                      <button type="button" style={btnAlterar} onClick={() => openEdit(row)}>
                        Alterar
                      </button>
                      <button type="button" style={btnExcluir} onClick={() => setDeleteRow(row)}>
                        Excluir
                      </button>
                      <button type="button" style={btnAutorizada} onClick={() => openReport(row.id)}>
                        ONU Autorizada
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-md p-6 border border-gray-200 dark:border-gray-800">
            <h2 className="text-lg font-semibold mb-4">Alterar ONU — {editRow.sn_onu}</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              {[
                ['vlan', 'VLAN'],
                ['slot', 'Slot'],
                ['port', 'Port'],
                ['ont_id', 'ONT ID'],
                ['lineprofile', 'Line Profile'],
                ['srvprofile', 'Srv Profile'],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="block text-gray-500 mb-1">{label}</label>
                  <input
                    className="w-full border rounded-lg px-3 py-2 dark:bg-[#0a0a0a] dark:border-gray-700"
                    value={editForm[key as keyof typeof editForm]}
                    onChange={(e) => setEditForm({ ...editForm, [key]: e.target.value })}
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button type="button" onClick={() => setEditRow(null)} className="px-4 py-2 text-sm border rounded-lg">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={saving}
                className="px-4 py-2 text-sm bg-[#ca8a04] text-white rounded-lg disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-md p-6 border border-gray-200 dark:border-gray-800">
            <h2 className="text-lg font-semibold mb-2">Excluir ONU Autorizada?</h2>
            <p className="text-sm text-gray-500 mb-4">
              Serial: <span className="font-mono">{deleteRow.sn_onu}</span>
              <br />
              OLT: {deleteRow.olt_name}
              <br />
              <br />
              Esta acao remove o registro das ONUs autorizadas. A ONU nao sera removida fisicamente da OLT.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteRow(null)} className="px-4 py-2 text-sm border rounded-lg">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 text-sm bg-[#DC2626] text-white rounded-lg disabled:opacity-50"
              >
                {deleting ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {(reportLoading || reportData) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#111111] rounded-xl w-full max-w-2xl p-6 border border-gray-200 dark:border-gray-800 max-h-[90vh] overflow-y-auto">
            {reportLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="animate-spin text-gray-400" />
              </div>
            ) : reportData ? (
              <>
                <h2 className="text-lg font-semibold mb-4">ONU Autorizada — {reportData.onu.sn_onu}</h2>
                <section className="mb-6">
                  <h3 className="text-sm font-semibold text-gray-500 border-b pb-1 mb-3">Dados da ONU</h3>
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <dt className="text-gray-500">OLT</dt>
                    <dd>
                      {reportData.onu.olt_name}
                      {reportData.onu.olt_model ? ` (${reportData.onu.olt_model})` : ''}
                    </dd>
                    <dt className="text-gray-500">Serial</dt>
                    <dd className="font-mono text-xs">{reportData.onu.sn_onu}</dd>
                    <dt className="text-gray-500">VLAN</dt>
                    <dd>{reportData.onu.vlan ?? '-'}</dd>
                    <dt className="text-gray-500">Slot/Port</dt>
                    <dd>
                      {reportData.onu.slot ?? 0}/{reportData.onu.port ?? '-'}
                    </dd>
                    <dt className="text-gray-500">ONT ID</dt>
                    <dd>{reportData.onu.ont_id ?? '-'}</dd>
                    <dt className="text-gray-500">Template</dt>
                    <dd>{reportData.onu.template_name || '-'}</dd>
                    <dt className="text-gray-500">Provisionado</dt>
                    <dd>{formatDateTime(reportData.onu.provisioned_at)}</dd>
                  </dl>
                </section>
                <section className="mb-6">
                  <h3 className="text-sm font-semibold text-gray-500 border-b pb-1 mb-3">Cliente vinculado</h3>
                  {reportData.onu.client_name ? (
                    <dl className="grid grid-cols-2 gap-2 text-sm">
                      <dt className="text-gray-500">Nome</dt>
                      <dd>{reportData.onu.client_name}</dd>
                      <dt className="text-gray-500">CPF/CNPJ</dt>
                      <dd>{reportData.onu.client_document || '-'}</dd>
                      <dt className="text-gray-500">Plano</dt>
                      <dd>
                        {reportData.onu.plan_name || '-'}
                        {reportData.onu.download_speed ? ` (${reportData.onu.download_speed} MB)` : ''}
                      </dd>
                      <dt className="text-gray-500">Login PPPoE</dt>
                      <dd>{reportData.onu.pppoe_username || '-'}</dd>
                      <dt className="text-gray-500">Status</dt>
                      <dd>{reportData.onu.contract_status || '-'}</dd>
                    </dl>
                  ) : (
                    <p className="text-sm text-gray-500">Nenhum contrato vinculado</p>
                  )}
                </section>
                <section className="mb-6">
                  <h3 className="text-sm font-semibold text-gray-500 border-b pb-1 mb-3">Sessoes PPPoE recentes</h3>
                  {reportData.sessions.length === 0 ? (
                    <p className="text-sm text-gray-500">Nenhuma sessao registrada</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-gray-500 border-b">
                            <th className="py-1 pr-2">Conexao</th>
                            <th className="py-1 pr-2">Desconexao</th>
                            <th className="py-1 pr-2">Duracao</th>
                            <th className="py-1">IP</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reportData.sessions.map((s, i) => (
                            <tr key={i} className="border-b border-gray-100 dark:border-gray-800">
                              <td className="py-1 pr-2">{formatDateTime(s.connected_at)}</td>
                              <td className="py-1 pr-2">
                                {s.disconnected_at ? formatDateTime(s.disconnected_at) : 'Ativa'}
                              </td>
                              <td className="py-1 pr-2">{formatDuration(s.duration_seconds)}</td>
                              <td className="py-1">{s.ip_address || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
                <section className="mb-6">
                  <h3 className="text-sm font-semibold text-gray-500 border-b pb-1 mb-3">Historico de atividade</h3>
                  {reportData.logs.length === 0 ? (
                    <p className="text-sm text-gray-500">Nenhum registro</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {reportData.logs.map((log, i) => (
                        <li key={i} className="text-gray-600 dark:text-gray-400">
                          <span className="text-gray-400">{formatDateTime(log.created_at)}</span>
                          {'  '}
                          <span className="font-medium">{log.user_name}</span>
                          {'  '}
                          {log.action}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <div className="flex justify-end">
                  <button type="button" onClick={() => setReportData(null)} className="px-4 py-2 text-sm border rounded-lg">
                    Fechar
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}
