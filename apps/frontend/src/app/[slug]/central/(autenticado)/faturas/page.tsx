'use client';

import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import PortalInvoicesContent from './PortalInvoicesContent';

export default function PortalInvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-[#DC2626]" size={24} />
        </div>
      }
    >
      <PortalInvoicesContent />
    </Suspense>
  );
}
