'use client';

import { PERMISSION_DENIED_MESSAGE } from '@/lib/permissions';

export function StockAccessDenied() {
  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-6 text-sm text-amber-200">
      {PERMISSION_DENIED_MESSAGE}
    </div>
  );
}
