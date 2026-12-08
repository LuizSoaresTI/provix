const CLIENT_INTERNAL_FIELDS = [
  'asaas_customer_id',
  'created_by',
  'ie_indicador',
  'inscricao_estadual',
  'nfcom_automatica',
] as const;

const CONTRACT_PUBLIC_FIELDS = [
  'id',
  'type',
  'status',
  'start_date',
  'end_date',
  'price',
  'due_day',
  'pppoe_username',
  'ip_address',
  'service_plan_id',
  'pop_id',
  'mikrotik_synced',
  'created_at',
  'is_online',
] as const;

export function sanitizeClientDetail(client: Record<string, unknown>) {
  const result = { ...client };
  for (const field of CLIENT_INTERNAL_FIELDS) {
    delete result[field];
  }
  return result;
}

export function sanitizeContractPublic(
  contract: Record<string, unknown>,
  includeNotes = false,
) {
  const fields: readonly string[] = includeNotes
    ? [...CONTRACT_PUBLIC_FIELDS, 'notes']
    : CONTRACT_PUBLIC_FIELDS;

  const result: Record<string, unknown> = {};
  for (const key of fields) {
    if (key in contract) {
      result[key] = contract[key];
    }
  }
  return result;
}

export function sanitizeContractsPublic(
  contracts: Record<string, unknown>[],
  includeNotes = false,
) {
  return contracts.map((contract) => sanitizeContractPublic(contract, includeNotes));
}

const INVOICE_LIST_FIELDS = [
  'id',
  'contract_id',
  'client_id',
  'reference_month',
  'amount',
  'discount',
  'fine',
  'interest',
  'total',
  'status',
  'due_date',
  'paid_at',
  'payment_method',
  'gateway',
  'created_at',
] as const;

const INVOICE_INTERNAL_FIELDS = [
  'pix_qrcode_image',
  'gateway_charge_id',
  'client_name',
  'client_cpf_cnpj',
  'pppoe_username',
  'service_plan_name',
  'boleto_barcode',
  'boleto_link',
  'boleto_pdf',
  'gateway_paid_at',
  'updated_at',
  'notes',
] as const;

const OCCURRENCE_PUBLIC_FIELDS = [
  'id',
  'number',
  'contract_id',
  'type',
  'occurrence_category',
  'sector',
  'responsible_user_id',
  'title',
  'description',
  'status',
  'opened_by',
  'opened_at',
  'closed_at',
  'resolution',
  'scheduled_at',
] as const;

export function sanitizeInvoiceListItem(invoice: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const key of INVOICE_LIST_FIELDS) {
    if (key in invoice) {
      result[key] = invoice[key];
    }
  }
  return result;
}

export function sanitizeInvoicesList(invoices: Record<string, unknown>[]) {
  return invoices.map((invoice) => sanitizeInvoiceListItem(invoice));
}

const INVOICE_REPORT_FIELDS = [
  ...INVOICE_LIST_FIELDS,
  'cancelled_at',
  'agreement_at',
  'client_name',
  'cpf_cnpj',
  'notes',
  'pix_qrcode',
  'boleto_barcode',
  'boleto_link',
  'vencido',
  'dias_em_atraso',
] as const;

function billingToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

export function sanitizeInvoiceReportItem(invoice: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const key of INVOICE_REPORT_FIELDS) {
    if (key in invoice) {
      result[key] = invoice[key];
    }
  }
  const due = typeof invoice.due_date === 'string' ? invoice.due_date.slice(0, 10) : '';
  const open = invoice.status === 'pending' || invoice.status === 'overdue';
  const today = billingToday();
  const late = Boolean(open && due && due < today);
  result.vencido = late;
  if (late && due) {
    const dueDate = new Date(`${due}T00:00:00`);
    const now = new Date(`${today}T00:00:00`);
    result.dias_em_atraso = Math.round((now.getTime() - dueDate.getTime()) / 86400000);
  } else {
    result.dias_em_atraso = 0;
  }
  return result;
}

export function sanitizeInvoiceDetail(invoice: Record<string, unknown>) {
  const result = sanitizeInvoiceListItem(invoice);
  if ('pix_qrcode' in invoice) {
    result.pix_qrcode = invoice.pix_qrcode;
  }
  for (const key of INVOICE_INTERNAL_FIELDS) {
    delete result[key];
  }
  return result;
}

export function sanitizeOccurrencePublic(occurrence: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const key of OCCURRENCE_PUBLIC_FIELDS) {
    if (key in occurrence) {
      result[key] = occurrence[key];
    }
  }
  return result;
}

export function sanitizeOccurrencesPublic(occurrences: Record<string, unknown>[]) {
  return occurrences.map((occurrence) => sanitizeOccurrencePublic(occurrence));
}

const SERVICE_ORDER_PUBLIC_FIELDS = [
  'id',
  'number',
  'occurrence_id',
  'occurrence_number',
  'occurrence_title',
  'occurrence_status',
  'occurrence_type',
  'contract_id',
  'client_id',
  'client_name',
  'reason',
  'complaint',
  'status',
  'technician_id',
  'technician_name',
  'scheduled_at',
  'created_at',
  'updated_at',
] as const;

export function sanitizeServiceOrderPublic(order: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const key of SERVICE_ORDER_PUBLIC_FIELDS) {
    if (key in order) {
      result[key] = order[key];
    }
  }
  return result;
}

const PAYMENT_PROMISE_PUBLIC_FIELDS = [
  'id',
  'contract_id',
  'invoice_id',
  'client_id',
  'client_name',
  'cpf_cnpj',
  'promised_date',
  'status',
  'invoice_amount',
  'invoice_due_date',
  'invoice_status',
  'created_by_name',
  'created_at',
  'fulfilled_at',
  'expired_at',
  'cancelled_at',
  'cancelled_by_name',
  'contract_released',
  'contract_reblocked',
  'mikrotik_warning',
] as const;

function dateOnly(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  return value;
}

export function sanitizePaymentPromisePublic(promise: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const key of PAYMENT_PROMISE_PUBLIC_FIELDS) {
    if (key in promise && promise[key] !== undefined) {
      result[key] = promise[key];
    }
  }
  if ('promised_date' in result) result.promised_date = dateOnly(result.promised_date);
  if ('invoice_due_date' in result) result.invoice_due_date = dateOnly(result.invoice_due_date);
  return result;
}

function opticalNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function txFromRawOutput(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const match = raw.match(/Tx optical power\(dBm\)\s*:\s*(-?\d+\.?\d*)/i);
  return match ? Number(match[1]) : null;
}

export function sanitizeOnuStatusPublic(
  contractId: number,
  status: Record<string, unknown>,
) {
  const onu =
    status.onu && typeof status.onu === 'object'
      ? (status.onu as Record<string, unknown>)
      : {};
  const tx = opticalNumber(status.onu_tx_dbm) ?? txFromRawOutput(status.raw_output);

  return {
    contract_id: contractId,
    provisioned: status.provisioned === true,
    online: typeof status.online === 'boolean' ? status.online : null,
    signal: opticalNumber(status.signal),
    olt_rx_signal: opticalNumber(status.olt_rx_signal),
    onu_tx_dbm: tx,
    phase_state: status.phase_state ?? null,
    admin_state: status.admin_state ?? null,
    serial_number: onu.serial_number ?? null,
    olt_id: onu.olt_id ?? null,
    olt_name: onu.olt_name ?? null,
    slot: onu.slot ?? null,
    port: onu.port ?? null,
    ont_id: onu.ont_id ?? null,
    last_signal: opticalNumber(onu.last_signal),
    last_check: onu.last_check ?? null,
    error: status.error ?? null,
  };
}
