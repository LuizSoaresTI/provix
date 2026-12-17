'use client';

import { useParams, useRouter } from 'next/navigation';
import { ContractFullView } from '@/components/contracts/ContractFullSheet';

export default function ContractDetailPage() {
  const { id, contractId } = useParams();
  const router = useRouter();

  return (
    <ContractFullView
      clientId={String(id || '')}
      contractId={String(contractId || '')}
      onClose={() => router.push(`/clientes/${id}?tab=contratos`)}
    />
  );
}
