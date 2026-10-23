'use client';

import { useParams } from 'next/navigation';
import MaintenanceForm from '@/components/network/MaintenanceForm';

export default function EditarManutencaoPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Editar manutencao</h1>
      {Number.isInteger(id) && id > 0 ? <MaintenanceForm maintenanceId={id} /> : <p>Manutencao invalida</p>}
    </div>
  );
}
