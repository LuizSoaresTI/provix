'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import ReportView from '@/components/reports/ReportView';
import { getReportDef } from '@/lib/report-config';

export default function ReportPage() {
  const { category, report } = useParams<{ category: string; report: string }>();
  const def = getReportDef(category, report);

  if (!def) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm provix-label">Relatorio nao encontrado.</p>
        <Link href="/relatorios" className="mt-4 inline-block text-sm text-[#DC2626] underline">
          Voltar
        </Link>
      </div>
    );
  }

  return (
    <div>
      <Link href="/relatorios" className="mb-4 inline-block text-sm text-[#DC2626] underline">
        Voltar aos relatorios
      </Link>
      <ReportView def={def} />
    </div>
  );
}
