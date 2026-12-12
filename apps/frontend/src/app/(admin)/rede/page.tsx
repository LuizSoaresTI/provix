'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Activity, Cable, FileCode, Radio, Server, Wifi, Wrench } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { canAccessModule } from '@/lib/permissions';
import { getPops, getNasList } from '@/lib/network-api';
import { getNetworkMaintenances } from '@/lib/network-maintenances';
import { getAuthorizedOnus, getOlts, getTemplates } from '@/lib/olt-api';
import { listCpeManagers } from '@/lib/cpe-managers';

function countOf(data: unknown) {
  return Array.isArray(data) ? data.length : 0;
}

export default function RedePage() {
  const router = useRouter();
  const { permissions } = useAuth();
  const canNetwork = canAccessModule(permissions, 'network');
  const canEquipment = canNetwork || canAccessModule(permissions, 'settings');
  const [popsCount, setPopsCount] = useState(0);
  const [nasCount, setNasCount] = useState(0);
  const [maintenanceCount, setMaintenanceCount] = useState(0);
  const [oltCount, setOltCount] = useState(0);
  const [onuCount, setOnuCount] = useState(0);
  const [templateCount, setTemplateCount] = useState(0);
  const [tr069Count, setTr069Count] = useState(0);

  useEffect(() => {
    if (!canNetwork) return;
    getPops().then(r => setPopsCount(countOf(r.data))).catch(() => {});
    getNasList().then(r => setNasCount(countOf(r.data))).catch(() => {});
    getNetworkMaintenances().then(r => setMaintenanceCount(countOf(r.data))).catch(() => {});
  }, [canNetwork]);

  useEffect(() => {
    if (!canEquipment) return;
    getOlts().then(r => setOltCount(countOf(r.data))).catch(() => {});
    getAuthorizedOnus().then(r => setOnuCount(countOf(r.data))).catch(() => {});
    getTemplates().then(r => setTemplateCount(countOf(r.data))).catch(() => {});
    listCpeManagers().then(r => setTr069Count(countOf(r.data))).catch(() => {});
  }, [canEquipment]);

  const cards = [
    canNetwork && { title: 'POPs', value: popsCount, hint: 'cadastrados', href: '/rede/pops', icon: Radio },
    canNetwork && { title: 'NAS', value: nasCount, hint: 'cadastrados', href: '/rede/nas', icon: Server },
    canEquipment && { title: 'OLTs Cadastradas', value: oltCount, hint: 'cadastradas', href: '/rede/olts', icon: Server },
    canEquipment && { title: 'Monitoramento', value: oltCount, hint: 'OLTs na leitura SNMP', href: '/rede/monitoramento', icon: Activity },
    canEquipment && { title: 'ONU Autorizadas', value: onuCount, hint: 'autorizadas', href: '/rede/olts?tab=onus', icon: Cable },
    canEquipment && { title: 'Templates OLT', value: templateCount, hint: 'cadastrados', href: '/rede/olts/templates', icon: FileCode },
    canEquipment && { title: 'TR-069', value: tr069Count, hint: 'servidores ACS', href: '/rede/tr069', icon: Wifi },
    canNetwork && { title: 'Manutencoes', value: maintenanceCount, hint: 'cadastradas', href: '/rede/manutencoes', icon: Wrench },
  ].filter(Boolean) as Array<{
    title: string;
    value: number;
    hint: string;
    href: string;
    icon: typeof Radio;
  }>;

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-6">Rede</h1>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.href}
              className="provix-card cursor-pointer hover:border-primary transition-colors"
              onClick={() => router.push(card.href)}
            >
              <div className="flex items-center gap-3 mb-3">
                <Icon size={24} className="text-primary" />
                <h2 className="text-lg font-semibold">{card.title}</h2>
              </div>
              <p className="text-3xl font-bold text-gray-900 dark:text-gray-100">{card.value}</p>
              <p className="text-sm text-gray-500 mt-1">{card.hint}</p>
              <button className="mt-4 text-sm text-primary hover:underline">Gerenciar →</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
