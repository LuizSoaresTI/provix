'use client';

import type { LucideIcon } from 'lucide-react';

type DashboardMetricCardProps = {
  label: string;
  value: string | number;
  subtext: string;
  subtextColor?: string;
  barColor: string;
  icon: LucideIcon;
  iconBg: string;
  iconColor: string;
};

export function DashboardMetricCard({
  label,
  value,
  subtext,
  subtextColor,
  barColor,
  icon: Icon,
  iconBg,
  iconColor,
}: DashboardMetricCardProps) {
  return (
    <div className="provix-metric-card">
      <div className="provix-metric-bar" style={{ background: barColor }} />
      <div className="mb-3.5 flex items-start justify-between">
        <span className="provix-metric-label">{label}</span>
        <div className="rounded-lg p-[7px]" style={{ background: iconBg }}>
          <Icon size={16} style={{ color: iconColor }} />
        </div>
      </div>
      <div className="provix-metric-value">{value}</div>
      <div className="provix-metric-sub" style={{ color: subtextColor || 'var(--muted-foreground)' }}>
        {subtext}
      </div>
    </div>
  );
}
