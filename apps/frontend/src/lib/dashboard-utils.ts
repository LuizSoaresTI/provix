export function formatDashboardDate(date: Date = new Date()) {
  return date.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function formatRelativeTime(minutesAgo: number, createdAt?: string) {
  if (minutesAgo < 1) return 'agora';
  if (minutesAgo < 60) return `${minutesAgo}min atras`;
  const hours = Math.floor(minutesAgo / 60);
  if (hours < 24) return `${hours}h atras`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ontem';
  if (days < 7) return `${days} dias atras`;
  if (createdAt) {
    return new Date(createdAt).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' });
  }
  return `${days} dias atras`;
}

export function getActivityStyle(action: string) {
  const text = action.toLowerCase();
  if (/cadastr|criad/.test(text)) {
    return { icon: 'user-plus' as const, color: '#16a34a', bg: '#dcfce7' };
  }
  if (/onu|provision/.test(text)) {
    return { icon: 'wifi' as const, color: '#2563eb', bg: '#eff6ff' };
  }
  if (/fatura|cobranc|pagamento|boleto/.test(text)) {
    return { icon: 'dollar' as const, color: '#ca8a04', bg: '#fefce8' };
  }
  if (/ocorrenc|ordem de serv|os #/.test(text)) {
    return { icon: 'alert-circle' as const, color: '#7c3aed', bg: '#f5f3ff' };
  }
  if (/suspens|bloque/.test(text)) {
    return { icon: 'lock' as const, color: '#DC2626', bg: '#fef2f2' };
  }
  if (/reativ/.test(text)) {
    return { icon: 'unlock' as const, color: '#16a34a', bg: '#dcfce7' };
  }
  return { icon: 'activity' as const, color: '#6b7280', bg: '#f3f4f6' };
}

export const fmtCurrency = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

export function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}
