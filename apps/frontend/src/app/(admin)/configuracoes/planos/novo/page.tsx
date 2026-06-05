import ServicePlanForm from '@/components/service-plans/ServicePlanForm';

export default function NovoPlanoPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold mb-6">Novo Plano de Serviço</h1>
      <ServicePlanForm mode="create" />
    </div>
  );
}
