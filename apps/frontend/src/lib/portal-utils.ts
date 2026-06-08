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

export function getPortalClientName(slug: string): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(`${storageKey(slug)}_name`);
}

export function clearPortalSession(slug: string) {
  localStorage.removeItem(`${storageKey(slug)}_token`);
  localStorage.removeItem(`${storageKey(slug)}_name`);
  document.cookie = `provix_portal_${slug}=; path=/${slug}/central; max-age=0`;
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
