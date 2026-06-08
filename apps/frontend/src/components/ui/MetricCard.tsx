'use client';

import { ReactNode } from 'react';

interface MetricCardProps {
  title: string;
  value: string | number;
  icon: ReactNode;
  trend?: { value: number; label: string };
  color?: 'default' | 'green' | 'red' | 'amber';
}

const colorMap = {
  default: 'provix-label',
  green: 'text-green-600 dark:text-green-400',
  red: 'text-red-600 dark:text-red-400',
  amber: 'text-amber-600 dark:text-amber-400',
};

export function MetricCard({ title, value, icon, trend, color = 'default' }: MetricCardProps) {
  return (
    <div className="provix-card">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm provix-label">{title}</span>
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${colorMap[color]}`} style={{ background: 'var(--muted)' }}>
          {icon}
        </div>
      </div>
      <p className="text-2xl font-semibold" style={{ color: 'var(--foreground)' }}>{value}</p>
      {trend && <p className="mt-1 text-xs provix-label">{trend.label}</p>}
    </div>
  );
}
