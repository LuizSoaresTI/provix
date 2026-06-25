'use client';

import StockProductForm from '@/components/stock/StockProductForm';
import { useStockPermission } from '@/hooks/useStockPermission';
import { StockAccessDenied } from '@/components/stock/StockAccessDenied';
import { Loader2 } from 'lucide-react';

export default function NovoProdutoEstoquePage() {
  const { canCreate, loading } = useStockPermission();

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  if (!canCreate) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold">Novo Produto</h1>
        <StockAccessDenied />
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Novo Produto</h1>
      <StockProductForm mode="create" />
    </div>
  );
}
