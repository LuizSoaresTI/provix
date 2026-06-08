'use client';

import { StatusBadge } from '@/components/ui/StatusBadge';

export default function ClientStatusBadge({ status }: { status: string }) {
  return <StatusBadge status={status} />;
}
