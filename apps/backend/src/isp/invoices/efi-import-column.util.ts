import * as XLSX from 'xlsx';

export type EfiImportColumnKey =
  | 'nome'
  | 'documento'
  | 'charge_id'
  | 'valor_total'
  | 'status'
  | 'due_date'
  | 'emission_date'
  | 'valor_pago'
  | 'paid_at'
  | 'barcode'
  | 'juros'
  | 'multa'
  | 'desconto';

const COLUMN_ALIASES: Record<EfiImportColumnKey, string[]> = {
  nome: ['nome', 'name', 'cliente', 'razaosocial', 'nomedocliente'],
  documento: ['documento', 'cpfcnpj', 'cpf', 'cnpj', 'doccliente', 'doc', 'cpfcnpjcliente'],
  charge_id: ['ncobranca', 'numerocobranca', 'cobranca', 'chargeid', 'idcobranca', 'numcobranca', 'nrocobranca'],
  valor_total: ['valortotal', 'valor', 'valordocobranca', 'valortotalcobranca'],
  status: ['status', 'situacao', 'situacaocobranca'],
  due_date: ['datavencimentodoboleto', 'datavencimento', 'vencimento', 'dtvencimento', 'datavenc'],
  emission_date: ['dataemissao', 'dataemissao', 'emissao', 'dtemissao'],
  valor_pago: ['valorpago', 'valorecebido', 'valorpagamento'],
  paid_at: ['datadepagamento', 'datapagamento', 'dtpagamento', 'pagamentoem'],
  barcode: ['codigodebarras', 'codigobarras', 'barcode', 'linhadigitavel', 'codbarra'],
  juros: ['juros', 'interest', 'valorjuros'],
  multa: ['multa', 'fine', 'valormulta'],
  desconto: ['desconto', 'discount', 'valordesconto'],
};

export function normalizeHeaderLabel(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function mapEfiImportHeaders(headers: unknown[]): Partial<Record<EfiImportColumnKey, number>> {
  const mapping: Partial<Record<EfiImportColumnKey, number>> = {};
  const normalized = headers.map((h) => normalizeHeaderLabel(h));

  for (const [key, aliases] of Object.entries(COLUMN_ALIASES) as [EfiImportColumnKey, string[]][]) {
    const idx = normalized.findIndex((h) => aliases.some((alias) => h === alias || h.includes(alias)));
    if (idx >= 0) mapping[key] = idx;
  }

  return mapping;
}

export function parseWorkbookRows(buffer: Buffer): { headers: string[]; rows: Record<string, unknown>[] } {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Planilha vazia');
  }
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, raw: false });
  if (!matrix.length) {
    throw new Error('Planilha sem linhas');
  }

  const headerRow = matrix[0] as unknown[];
  const headers = headerRow.map((h, i) => String(h ?? `col_${i + 1}`));
  const columnMap = mapEfiImportHeaders(headerRow);

  const rows: Record<string, unknown>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const line = matrix[i] as unknown[];
    if (!line || line.every((cell) => cell == null || String(cell).trim() === '')) continue;

    const raw: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      raw[header] = line[idx] ?? null;
    });

    const mapped: Record<string, unknown> = { __row_index: i + 1 };
    for (const [key, idx] of Object.entries(columnMap)) {
      mapped[key] = line[idx] ?? null;
    }
    mapped.__raw = raw;
    rows.push(mapped);
  }

  return { headers, rows };
}

export function normalizeDocument(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}

export function parseMoney(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number' && !Number.isNaN(value)) return +value.toFixed(2);
  const raw = String(value).trim();
  if (!raw) return null;
  let normalized = raw.replace(/[^\d,.-]/g, '');
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  }
  const num = Number(normalized);
  return Number.isNaN(num) ? null : +num.toFixed(2);
}

export function parseDateValue(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${mm}-${dd}`;
    }
  }
  const raw = String(value).trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (br) {
    return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  }
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}

export function parseDateTimeValue(value: unknown): string | null {
  const dateOnly = parseDateValue(value);
  if (!dateOnly) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 19).replace('T', ' ');
  const raw = String(value).trim();
  const timeMatch = raw.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (timeMatch) {
    const hh = timeMatch[1].padStart(2, '0');
    const mi = timeMatch[2].padStart(2, '0');
    const ss = (timeMatch[3] || '00').padStart(2, '0');
    return `${dateOnly} ${hh}:${mi}:${ss}`;
  }
  return `${dateOnly} 00:00:00`;
}

export type MappedInvoiceStatus = 'pending' | 'paid' | 'overdue' | 'cancelled' | 'revisar';

export function mapEfiStatus(raw: unknown): { status: MappedInvoiceStatus; status_raw: string } {
  const statusRaw = String(raw ?? '').trim();
  const norm = normalizeHeaderLabel(statusRaw);

  if (!norm) return { status: 'revisar', status_raw: statusRaw };

  const paid = ['paid', 'pago', 'paga', 'liquidado', 'liquidada', 'baixado', 'baixada', 'settled', 'confirmado', 'confirmada', 'recebido', 'recebida'];
  const pending = ['pending', 'pendente', 'aguardando', 'aberto', 'emaberto', 'aguardandopagamento', 'waiting', 'unpaid', 'naopago'];
  const overdue = ['overdue', 'vencido', 'vencida', 'atrasado', 'atrasada', 'expirado', 'expirada'];
  const cancelled = ['cancelled', 'cancelado', 'cancelada', 'estornado', 'estornada'];

  if (paid.some((s) => norm === s || norm.includes(s))) return { status: 'paid', status_raw: statusRaw };
  if (cancelled.some((s) => norm === s || norm.includes(s))) return { status: 'cancelled', status_raw: statusRaw };
  if (overdue.some((s) => norm === s || norm.includes(s))) return { status: 'overdue', status_raw: statusRaw };
  if (pending.some((s) => norm === s || norm.includes(s))) return { status: 'pending', status_raw: statusRaw };

  return { status: 'revisar', status_raw: statusRaw };
}

export function referenceMonthFromDueDate(dueDate: string | null, emissionDate?: string | null): string | null {
  const source = dueDate || emissionDate;
  if (!source) return null;
  return source.slice(0, 7);
}
