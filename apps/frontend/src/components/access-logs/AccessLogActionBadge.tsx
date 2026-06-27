'use client';

import {
  accessLogActionBadgeClass,
  accessLogActionLabel,
} from '@/lib/access-logs-utils';

export default function AccessLogActionBadge({ action }: { action: string }) {
  return (
    <span className={`provix-badge ${accessLogActionBadgeClass(action)}`}>
      {accessLogActionLabel(action)}
    </span>
  );
}
