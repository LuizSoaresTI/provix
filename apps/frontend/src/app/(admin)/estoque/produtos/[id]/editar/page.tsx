'use client';

import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import StockProductForm from '@/components/stock/StockProductForm';
import { useStockPermission } from '@/hooks/useStockPermission';
import { StockAccessDenied } from '@/components/stock/StockAccessDenied';

export default function EditarProdutoEstoquePage() {
  const params = useParams();
  const id = Number(params.id);
  const { canEdit, loading } = useStockPermission();

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-gray-400" size={32} />
      </div>
    );
  }

  if (!canEdit) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold">Editar Produto</h1>
        <StockAccessDenied />
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Editar Produto</h1>
      <StockProductForm mode="edit" productId={id} />
    </div>
  );
}
