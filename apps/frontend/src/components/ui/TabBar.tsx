'use client';

import type { LucideIcon } from 'lucide-react';

export type TabItem = {
  id: string;
  label: string;
  icon?: LucideIcon;
};

type TabBarProps = {
  tabs: TabItem[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
};

export function TabBar({ tabs, active, onChange, className = '' }: TabBarProps) {
  return (
    <div className={`provix-tab-bar ${className}`}>
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`provix-tab ${isActive ? 'provix-tab-active' : 'provix-tab-inactive'}`}
          >
            {Icon && <Icon size={16} />}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
