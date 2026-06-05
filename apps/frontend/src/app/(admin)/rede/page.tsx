'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Radio, Server } from 'lucide-react';
import { getPops, getNasList } from '@/lib/network-api';

export default function RedePage() {
  const router = useRouter();
  const [popsCount, setPopsCount] = useState(0);
  const [nasCount, setNasCount] = useState(0);

  useEffect(() => {
    getPops().then(r => setPopsCount(r.data.length)).catch(() => {});
    getNasList().then(r => setNasCount(r.data.length)).catch(() => {});
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-6">Rede</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-6 cursor-pointer hover:border-primary transition-colors" onClick={() => router.push('/rede/pops')}>
          <div className="flex items-center gap-3 mb-3"><Radio size={24} className="text-primary" /><h2 className="text-lg font-semibold">POPs</h2></div>
          <p className="text-3xl font-bold text-gray-900 dark:text-gray-100">{popsCount}</p>
          <p className="text-sm text-gray-500 mt-1">cadastrados</p>
          <button className="mt-4 text-sm text-primary hover:underline">Gerenciar →</button>
        </div>
        <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-6 cursor-pointer hover:border-primary transition-colors" onClick={() => router.push('/rede/nas')}>
          <div className="flex items-center gap-3 mb-3"><Server size={24} className="text-primary" /><h2 className="text-lg font-semibold">NAS</h2></div>
          <p className="text-3xl font-bold text-gray-900 dark:text-gray-100">{nasCount}</p>
          <p className="text-sm text-gray-500 mt-1">cadastrados</p>
          <button className="mt-4 text-sm text-primary hover:underline">Gerenciar →</button>
        </div>
      </div>
    </div>
  );
}
