export type AccessLogAction = 'login_ok' | 'login_failed' | 'logout';

export function formatAccessLogDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export function accessLogActionLabel(action: string): string {
  switch (action) {
    case 'login_ok':
      return 'Login OK';
    case 'login_failed':
      return 'Login Falhou';
    case 'logout':
      return 'Logout';
    default:
      return action;
  }
}

export function accessLogActionBadgeClass(action: string): string {
  switch (action) {
    case 'login_ok':
      return 'provix-badge-success';
    case 'login_failed':
      return 'provix-badge-danger';
    case 'logout':
      return 'provix-badge-neutral';
    default:
      return 'provix-badge-neutral';
  }
}
