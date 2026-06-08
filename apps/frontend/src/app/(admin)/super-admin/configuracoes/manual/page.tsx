'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Book, Printer } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { DEVELOPER_MANUAL } from '@/data/developer-manual';

export default function DeveloperManualPage() {
  const router = useRouter();
  const { isSuperAdmin, loading } = useAuth();

  useEffect(() => {
    if (!loading && !isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [loading, isSuperAdmin, router]);

  if (loading || !isSuperAdmin) return null;

  return (
    <div className="mx-auto max-w-[900px] px-1 py-2 sm:px-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Book size={22} className="text-[#F97316] flex-shrink-0" aria-hidden="true" />
          <div>
            <h1 className="m-0 text-lg font-medium text-gray-900 dark:text-gray-100">
              Manual do Desenvolvedor
            </h1>
            <p className="m-0 text-xs text-gray-400">
              Documentacao tecnica do Provix v1.0.0-beta
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-[#111111] dark:text-gray-200 dark:hover:bg-[#1a1a1a]"
        >
          <Printer size={14} aria-hidden="true" />
          Imprimir
        </button>
      </div>

      <div className="markdown-content rounded-xl border border-gray-200 bg-white p-6 sm:p-8 dark:border-gray-800 dark:bg-[#111111]">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{DEVELOPER_MANUAL}</ReactMarkdown>
      </div>
    </div>
  );
}
