const storageKey = (slug: string) => `provix_portal_${slug}`;

export function getPortalToken(slug: string): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(`${storageKey(slug)}_token`);
}

export function setPortalSession(slug: string, token: string, clientName: string) {
  localStorage.setItem(`${storageKey(slug)}_token`, token);
  localStorage.setItem(`${storageKey(slug)}_name`, clientName);
  document.cookie = `provix_portal_${slug}=${token}; path=/${slug}/central`;
}

export function setPortalSupportSession(slug: string, startedAt?: string) {
  localStorage.setItem(`${storageKey(slug)}_support_session`, 'true');
  localStorage.setItem(
    `${storageKey(slug)}_support_started`,
    startedAt || new Date().toISOString(),
  );
}

export function isPortalSupportSession(slug: string): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(`${storageKey(slug)}_support_session`) === 'true';
}

export function getPortalSupportStartedAt(slug: string): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(`${storageKey(slug)}_support_started`);
}

export function clearPortalSupportSession(slug: string) {
  localStorage.removeItem(`${storageKey(slug)}_support_session`);
  localStorage.removeItem(`${storageKey(slug)}_support_started`);
}

export function getPortalClientName(slug: string): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(`${storageKey(slug)}_name`);
}

export function clearPortalSession(slug: string) {
  localStorage.removeItem(`${storageKey(slug)}_token`);
  localStorage.removeItem(`${storageKey(slug)}_name`);
  clearPortalSupportSession(slug);
  document.cookie = `provix_portal_${slug}=; path=/${slug}/central; max-age=0`;
}

export function formatPortalContactPhone(value?: string | null): string {
  if (!value?.trim()) return '';
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return value.trim();
}

export function portalContactTelHref(value?: string | null): string | null {
  if (!value?.trim()) return null;
  const digits = value.replace(/\D/g, '');
  return digits ? `tel:+55${digits}` : null;
}

export function formatCpfCnpj(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return digits
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export function assetUrl(path?: string | null) {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  const base = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || '';
  return `${base}${path}`;
}

export function fmtMoney(value: number | string | null | undefined) {
  const n = Number(value || 0);
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function fmtDate(value?: string | null) {
  if (!value) return '-';
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T12:00:00`).toLocaleDateString('pt-BR');
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('pt-BR');
}

export function fmtMonthYear(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value);
  return d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

export function fmtMoneyPlain(value: number | string | null | undefined) {
  const n = Number(value || 0);
  return n.toFixed(2).replace('.', ',');
}

export function invoiceStatusLabel(status: string) {
  const map: Record<string, string> = {
    pending: 'Pendente',
    overdue: 'Vencida',
    paid: 'Paga',
    cancelled: 'Cancelada',
  };
  return map[status] || status;
}

export function invoiceStatusStyle(status: string): {
  background: string;
  color: string;
  border: string;
} {
  if (status === 'paid') {
    return { background: '#dcfce7', color: '#16a34a', border: '0.5px solid #86efac' };
  }
  if (status === 'overdue') {
    return { background: '#fef2f2', color: '#DC2626', border: '0.5px solid #fca5a5' };
  }
  if (status === 'cancelled') {
    return { background: '#f3f4f6', color: '#6b7280', border: '0.5px solid #d1d5db' };
  }
  return { background: '#fefce8', color: '#ca8a04', border: '0.5px solid #fde047' };
}

export function isPayableInvoiceStatus(status: string) {
  return status === 'pending' || status === 'overdue';
}

export function isVisiblePortalInvoice(status: string) {
  return isPayableInvoiceStatus(status) || status === 'paid';
}

const BANK_GATEWAYS = new Set(['sicoob', 'efi', 'asaas']);

function portalField(value?: string | null) {
  return String(value ?? '').trim();
}

function portalGateway(invoice: { gateway?: string | null }) {
  return portalField(invoice.gateway).toLowerCase();
}

function hasPortalCharge(invoice: { gateway_charge_id?: string | number | null }) {
  return invoice.gateway_charge_id !== null && invoice.gateway_charge_id !== undefined && String(invoice.gateway_charge_id).trim() !== '';
}

export function hasPortalBoleto(invoice: {
  boleto_barcode?: string | null;
  boleto_link?: string | null;
  boleto_pdf?: string | null;
  payment_method?: string | null;
  gateway_charge_id?: string | number | null;
  gateway?: string | null;
  pix_qrcode?: string | null;
}) {
  if (portalField(invoice.boleto_barcode) || portalField(invoice.boleto_link) || portalField(invoice.boleto_pdf)) {
    return true;
  }
  if (portalField(invoice.payment_method).toLowerCase() === 'boleto') {
    return true;
  }
  const gw = portalGateway(invoice);
  if (hasPortalCharge(invoice) && BANK_GATEWAYS.has(gw)) {
    return portalField(invoice.payment_method).toLowerCase() === 'boleto' || portalField(invoice.boleto_barcode).length > 0 || portalField(invoice.boleto_pdf).length > 0 || portalField(invoice.pix_qrcode).length > 0;
  }
  return false;
}

export function hasPortalPix(invoice: {
  pix_qrcode?: string | null;
  gateway_charge_id?: string | number | null;
  gateway?: string | null;
  payment_method?: string | null;
}) {
  if (portalField(invoice.pix_qrcode)) return true;
  if (portalField(invoice.payment_method).toLowerCase() === 'pix' && hasPortalCharge(invoice)) return true;
  const gw = portalGateway(invoice);
  if (hasPortalCharge(invoice) && BANK_GATEWAYS.has(gw)) return true;
  return false;
}

export function isPortalHybridInvoice(invoice: {
  boleto_barcode?: string | null;
  boleto_link?: string | null;
  boleto_pdf?: string | null;
  payment_method?: string | null;
  pix_qrcode?: string | null;
}) {
  return hasPortalBoleto(invoice) && hasPortalPix(invoice);
}

export function connectionLabel(status: string) {
  const map: Record<string, string> = {
    online: 'Online',
    offline: 'Offline',
    suspended: 'Suspenso',
    inactive: 'Inativo',
  };
  return map[status] || status;
}

export function connectionColor(status: string) {
  const map: Record<string, string> = {
    online: '#16a34a',
    offline: '#6b7280',
    suspended: '#DC2626',
    inactive: '#9ca3af',
  };
  return map[status] || '#6b7280';
}
