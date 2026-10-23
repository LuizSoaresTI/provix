import { getApiBaseUrl } from '../../isp/gateways/gateway-webhook.util';
import { calculateLateCharges } from '../../isp/invoices/invoice-late-charges.util';
import { splitBoletoCode } from './boleto-code.util';

export type TituloRow = {
  id: number;
  contract_id: number;
  amount: string | number;
  discount: string | number;
  total: string | number;
  status: string;
  due_date: string | null;
  paid_on: string | null;
  cancelled_on: string | null;
  issued_on: string | null;
  paid_by: string | null;
  pix_qrcode: string | null;
  boleto_barcode: string | null;
  boleto_link: string | null;
  notes: string | null;
  agreement_invoice_id: number | null;
  client_name: string | null;
  cpf_cnpj: string | null;
  portador: string | null;
};

function money(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed)) return 0;
  return Number(parsed.toFixed(2));
}

function digits(value: string | null | undefined): string {
  return String(value ?? '').replace(/\D/g, '');
}

function text(value: string | null | undefined): string {
  return String(value ?? '').trim();
}

function statusLabel(status: string): string {
  if (status === 'paid') return 'pago';
  if (status === 'cancelled') return 'cancelado';
  return 'aberto';
}

export function presentTitulo(
  row: TituloRow,
  settings: { fine_percentage?: string | number; interest_daily?: string | number },
  acordados: number[],
) {
  const amount = money(row.amount);
  const discount = money(row.discount);
  const open = row.status === 'pending' || row.status === 'overdue';
  const late = open ? calculateLateCharges(amount, discount, row.due_date || '', new Date(), settings) : null;
  const valorCorrigido = late ? late.total : row.status === 'paid' ? money(row.total) : money(amount - discount);
  const codes = splitBoletoCode(row.boleto_barcode);
  const link = text(row.boleto_link);
  const linkPdf = `${getApiBaseUrl()}/v1/invoices/${Number(row.id)}/pdf`;

  return {
    id: Number(row.id),
    clienteNome: text(row.client_name),
    clienteCpfcnpj: digits(row.cpf_cnpj),
    clienteContrato: Number(row.contract_id),
    portador: text(row.portador),
    numeroDocumento: Number(row.id),
    nossoNumero: '',
    link,
    link_cobranca: link,
    link_pdf: linkPdf,
    status: statusLabel(row.status),
    valor: amount,
    valorDesconto: discount,
    valorCorrigido,
    valorPago: row.status === 'paid' ? money(row.total) : 0,
    valorPagoParcial: 0,
    codigoBarras: codes.codigoBarras,
    linhaDigitavel: codes.linhaDigitavel,
    codigoPix: text(row.pix_qrcode),
    dataEmissao: text(row.issued_on),
    dataVencimento: text(row.due_date),
    dataPagamento: text(row.paid_on),
    dataCancelamento: text(row.cancelled_on),
    demonstrativo: text(row.notes),
    acordoPagamento: {
      acordados: acordados.map((id) => ({ id })),
      cobrados: row.agreement_invoice_id ? [{ id: Number(row.agreement_invoice_id) }] : [],
    },
    usuario_baixa: text(row.paid_by),
    vencido: Boolean(late && late.daysLate > 0),
    dias_em_atraso: late?.daysLate || 0,
  };
}
