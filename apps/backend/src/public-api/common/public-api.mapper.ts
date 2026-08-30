const CLIENT_INTERNAL_FIELDS = [
  'asaas_customer_id',
  'created_by',
  'ie_indicador',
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
  'title',
  'description',
  'status',
  'opened_by',
  'opened_at',
  'closed_at',
  'resolution',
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
