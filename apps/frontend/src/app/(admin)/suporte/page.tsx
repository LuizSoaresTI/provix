'use client';

import Link from 'next/link';
import { HeadphonesIcon, Users, Wrench } from 'lucide-react';

export default function SuportePage() {
  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <HeadphonesIcon size={28} className="text-primary" />
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Suporte</h1>
      </div>

      <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-8 max-w-2xl">
        <p className="text-gray-600 dark:text-gray-400 mb-6">
          O módulo central de suporte está em desenvolvimento. Enquanto isso, use as ordens de serviço
          vinculadas a cada cliente e contrato.
        </p>

        <div className="space-y-3">
          <Link
            href="/clientes"
            className="flex items-center gap-3 p-4 rounded-lg border border-gray-200 dark:border-gray-800 hover:border-primary transition-colors"
          >
            <Users size={20} className="text-primary shrink-0" />
            <div>
              <p className="font-medium text-gray-900 dark:text-gray-100">Clientes</p>
              <p className="text-sm text-gray-500">Abra o cliente e veja a aba de ordens de serviço</p>
            </div>
          </Link>

          <div className="flex items-center gap-3 p-4 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 text-gray-500">
            <Wrench size={20} className="shrink-0" />
            <p className="text-sm">Painel unificado de chamados — em breve</p>
          </div>
        </div>
      </div>
    </div>
  );
}
