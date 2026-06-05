const ROLE_STYLES: Record<string, { label: string; bg: string; color: string }> = {
  admin: { label: 'Admin', bg: '#FEE2E2', color: '#DC2626' },
  technician: { label: 'Técnico', bg: '#DBEAFE', color: '#2563EB' },
  attendant: { label: 'Atendente', bg: '#DCFCE7', color: '#16A34A' },
  financial: { label: 'Financeiro', bg: '#FFEDD5', color: '#D97706' },
  operator: { label: 'Atendente', bg: '#DCFCE7', color: '#16A34A' },
  support: { label: 'Atendente', bg: '#DCFCE7', color: '#16A34A' },
};

export default function UserRoleBadge({ role }: { role: string }) {
  const style = ROLE_STYLES[role] || { label: role, bg: '#F3F4F6', color: '#6B7280' };
  return (
    <span
      className="px-2 py-0.5 rounded text-xs font-medium"
      style={{ backgroundColor: style.bg, color: style.color }}
    >
      {style.label}
    </span>
  );
}
