'use client';
import { useParams } from 'next/navigation';
import ServicePlanForm from '@/components/service-plans/ServicePlanForm';

export default function EditarPlanoPage() {
  const { id } = useParams();
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold mb-6">Editar Plano de Serviço</h1>
      <ServicePlanForm mode="edit" planId={id as string} />
    </div>
  );
}
