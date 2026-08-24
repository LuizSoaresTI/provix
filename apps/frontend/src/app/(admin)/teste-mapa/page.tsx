'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import MapLocationPicker from '@/components/common/MapLocationPicker';

const SAMPLE_ADDRESS =
  'Avenida Nossa Senhora do Rosario, 123, Felipe Camarao, Natal, RN';

export default function TesteMapaPage() {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  return (
    <div>
      <PageHeader
        title="Teste do mapa (temporario)"
        subtitle="Pagina isolada da Parte 3/4. Sera removida na Parte 4 antes do commit."
      />
      <div className="max-w-3xl space-y-4">
        <p className="text-sm text-[var(--muted-foreground)]">
          Endereco de exemplo: {SAMPLE_ADDRESS}
        </p>
        <MapLocationPicker
          addressQuery={SAMPLE_ADDRESS}
          onChange={(lat, lng) => setCoords({ lat, lng })}
        />
        <div className="provix-card text-sm">
          <h3 className="provix-card-title">Ultimo onChange</h3>
          <p className="provix-value">
            {coords
              ? `${coords.lat.toFixed(7)}, ${coords.lng.toFixed(7)}`
              : 'Aguardando geocode ou arrasto do pino.'}
          </p>
        </div>
      </div>
    </div>
  );
}
