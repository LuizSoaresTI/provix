export const fmtBRL = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v);

export const fmtDate = (d?: string | null) => {
  if (!d) return '—';
  const raw = String(d).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return new Date(`${raw.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR');
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('pt-BR');
};

export const todayISO = () => new Date().toISOString().slice(0, 10);

export const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const previousMonth = () => {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const PAYMENT_METHODS = [
  'PIX',
  'Dinheiro',
  'Transferencia',
  'Boleto',
  'Cartao',
  'Debito automatico',
];

export const PAYABLE_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pendente', className: 'bg-amber-500/15 text-amber-500' },
  paid: { label: 'Pago', className: 'bg-green-500/15 text-green-500' },
  overdue: { label: 'Vencido', className: 'bg-red-500/15 text-red-500' },
  cancelled: { label: 'Cancelado', className: 'bg-gray-500/15 text-gray-400' },
};

export const RECEIVABLE_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pendente', className: 'bg-amber-500/15 text-amber-500' },
  received: { label: 'Recebido', className: 'bg-green-500/15 text-green-500' },
  overdue: { label: 'Vencido', className: 'bg-red-500/15 text-red-500' },
  cancelled: { label: 'Cancelado', className: 'bg-gray-500/15 text-gray-400' },
};

export const RECEIVABLE_TYPE: Record<string, string> = {
  equipment_sale: 'Venda de Equipamento',
  service: 'Servico Avulso',
  other: 'Outros',
};

export const FINANCING_TYPE: Record<string, string> = {
  vehicle: 'Veiculo',
  equipment: 'Equipamento',
  loan: 'Emprestimo',
};

export const FINANCING_STATUS: Record<string, { label: string; className: string }> = {
  active: { label: 'Ativo', className: 'bg-blue-500/15 text-blue-400' },
  paid_off: { label: 'Quitado', className: 'bg-green-500/15 text-green-500' },
  cancelled: { label: 'Cancelado', className: 'bg-gray-500/15 text-gray-400' },
};

export const INSTALLMENT_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pendente', className: 'bg-amber-500/15 text-amber-500' },
  paid: { label: 'Pago', className: 'bg-green-500/15 text-green-500' },
  overdue: { label: 'Vencido', className: 'bg-red-500/15 text-red-500' },
};

import { PERMISSION_DENIED_MESSAGE } from './permissions';

export function extractError(err: unknown): string {
  const e = err as { response?: { status?: number; data?: { message?: string | string[] } } };
  if (e.response?.status === 403) {
    return PERMISSION_DENIED_MESSAGE;
  }
  const msg = e.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  return msg || 'Erro ao processar solicitacao';
}
