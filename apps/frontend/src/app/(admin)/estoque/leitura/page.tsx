'use client';

import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import StockQuickScanView from '@/components/stock/StockQuickScanView';
import { useStockPermission } from '@/hooks/useStockPermission';
import { StockAccessDenied } from '@/components/stock/StockAccessDenied';

function LeituraRapidaContent() {
  const { canView, loading } = useStockPermission();

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  if (!canView) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold">Leitura Rapida</h1>
        <StockAccessDenied />
      </div>
    );
  }

  return <StockQuickScanView />;
}

export default function LeituraRapidaPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-gray-400" size={32} />
        </div>
      }
    >
      <LeituraRapidaContent />
    </Suspense>
  );
}
