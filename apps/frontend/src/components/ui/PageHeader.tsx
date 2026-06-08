'use client';

import { ReactNode } from 'react';

type PageHeaderProps = {
  avatar?: string;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ avatar, title, subtitle, badge, actions }: PageHeaderProps) {
  const initials = avatar || title?.slice(0, 2).toUpperCase() || '??';

  return (
    <div className="provix-page-header">
      <div className="flex min-w-0 flex-wrap items-center gap-4">
        <div className="provix-avatar">{initials}</div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[var(--foreground)]">{title}</h1>
            {badge}
          </div>
          {subtitle && (
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
