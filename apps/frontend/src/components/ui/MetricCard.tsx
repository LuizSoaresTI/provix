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
  default: { icon: '#6b7280', bg: 'bg-gray-100 dark:bg-gray-800' },
  green:   { icon: '#16a34a', bg: 'bg-green-50 dark:bg-green-950' },
  red:     { icon: '#DC2626', bg: 'bg-red-50 dark:bg-red-950' },
  amber:   { icon: '#d97706', bg: 'bg-amber-50 dark:bg-amber-950' },
};

export function MetricCard({ title, value, icon, trend, color = 'default' }: MetricCardProps) {
  return (
    <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm text-gray-500 dark:text-gray-400">{title}</span>
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${colorMap[color].bg}`}
          style={{ color: colorMap[color].icon }}>
          {icon}
        </div>
      </div>
      <p className="text-2xl font-semibold text-gray-900 dark:text-gray-100">{value}</p>
      {trend && (
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{trend.label}</p>
      )}
    </div>
  );
}
