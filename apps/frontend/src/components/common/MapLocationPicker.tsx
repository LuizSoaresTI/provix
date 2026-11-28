'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { LocateFixed, MapPin } from 'lucide-react';
import { searchGeocode } from '@/lib/isp-api';

const MapCanvas = dynamic(() => import('./MapOsmCanvas'), { ssr: false });

const NATAL_CENTER = { lat: -5.79, lng: -35.21 };
const DEFAULT_HEIGHT = '320px';
const GEOCODE_DEBOUNCE_MS = 500;

export type MapSearchResult = {
  lat: number;
  lng: number;
  displayName?: string;
};

export type MapLocationPickerProps = {
  addressQuery?: string;
  initialLat?: number;
  initialLng?: number;
  onChange?: (lat: number, lng: number) => void;
  searchAddress?: (query: string) => Promise<MapSearchResult | null>;
  height?: string;
  readOnly?: boolean;
  embedded?: boolean;
};

type LatLng = { lat: number; lng: number };

function parseCoords(lat?: number, lng?: number): LatLng | null {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function formatCoords(pos: LatLng): string {
  return `${pos.lat.toFixed(6)}, ${pos.lng.toFixed(6)}`;
}

export default function MapLocationPicker({
  addressQuery,
  initialLat,
  initialLng,
  onChange,
  searchAddress,
  height = DEFAULT_HEIGHT,
  readOnly = false,
  embedded = false,
}: MapLocationPickerProps) {
  const saved = parseCoords(initialLat, initialLng);
  const [mapOpen, setMapOpen] = useState(false);
  const [center, setCenter] = useState<LatLng>(saved ?? NATAL_CENTER);
  const [marker, setMarker] = useState<LatLng>(saved ?? NATAL_CENTER);
  const [hasCoords, setHasCoords] = useState(!!saved);
  const [geocoding, setGeocoding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const searchAddressRef = useRef(searchAddress);
  searchAddressRef.current = searchAddress;
  const skipFirstQuery = useRef(!!saved);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeq = useRef(0);

  const applyPosition = useCallback((lat: number, lng: number, notify: boolean) => {
    const next = { lat, lng };
    setCenter(next);
    setMarker(next);
    if (notify) {
      setHasCoords(true);
      onChangeRef.current?.(lat, lng);
      return;
    }
    setHasCoords(false);
  }, []);

  const geocodeAddress = useCallback(
    async (query: string) => {
      const q = query.trim();
      if (!q) {
        setError(null);
        applyPosition(NATAL_CENTER.lat, NATAL_CENTER.lng, false);
        return;
      }

      const seq = ++requestSeq.current;
      setGeocoding(true);
      setError(null);
      try {
        const locate = searchAddressRef.current;
        const data = locate ? await locate(q) : (await searchGeocode(q)).data;
        if (seq !== requestSeq.current) return;
        if (
          data &&
          typeof data.lat === 'number' &&
          typeof data.lng === 'number' &&
          Number.isFinite(data.lat) &&
          Number.isFinite(data.lng)
        ) {
          applyPosition(data.lat, data.lng, true);
          return;
        }
        applyPosition(NATAL_CENTER.lat, NATAL_CENTER.lng, false);
        setError('Endereco nao encontrado. Arraste o pino para a posicao correta.');
      } catch {
        if (seq !== requestSeq.current) return;
        applyPosition(NATAL_CENTER.lat, NATAL_CENTER.lng, false);
        setError('Nao foi possivel localizar o endereco. Posicione o pino manualmente.');
      } finally {
        if (seq === requestSeq.current) setGeocoding(false);
      }
    },
    [applyPosition],
  );

  useEffect(() => {
    if (readOnly) return;
    if (skipFirstQuery.current) {
      skipFirstQuery.current = false;
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void geocodeAddress(addressQuery || '');
    }, GEOCODE_DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [addressQuery, geocodeAddress, readOnly]);

  const useMyLocation = () => {
    if (readOnly || locating) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Este navegador nao informa a localizacao.');
      return;
    }
    if (!window.isSecureContext) {
      setError('A localizacao do aparelho so funciona em pagina HTTPS.');
      return;
    }
    setLocating(true);
    setError(null);
    setMapOpen(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        requestSeq.current += 1;
        applyPosition(position.coords.latitude, position.coords.longitude, true);
        setLocating(false);
      },
      () => {
        setLocating(false);
        setError('Nao foi possivel obter a localizacao. Permita o acesso no navegador ou arraste o pino.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const onMarkerDragEnd = (lat: number, lng: number) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    setMarker({ lat, lng });
    setHasCoords(true);
    setError(null);
    onChangeRef.current?.(lat, lng);
  };

  const shell = embedded
    ? 'rounded-xl border border-gray-200 bg-gray-50 p-4 text-gray-900'
    : 'provix-card';
  const titleClass = embedded
    ? 'flex items-center gap-2 text-sm font-medium text-gray-900'
    : 'provix-card-title';
  const coordsClass = embedded
    ? 'mt-1 font-mono text-xs text-gray-600'
    : 'provix-value font-mono text-[13px]';
  const hintClass = embedded ? 'mb-3 text-xs text-gray-500' : 'mb-3 text-xs text-[var(--muted-foreground)]';

  return (
    <div className={shell}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className={titleClass}>
            <MapPin size={16} className={embedded ? 'text-[#F97316]' : 'provix-card-title-icon'} />
            Localizacao no mapa
          </h3>
          <p className={coordsClass}>
            {hasCoords ? formatCoords(marker) : 'Nao definido'}
            {geocoding && <span className="ml-2 font-sans">Buscando...</span>}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {!readOnly && (
            <button
              type="button"
              onClick={useMyLocation}
              disabled={locating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
            >
              <LocateFixed size={14} />
              {locating ? 'Localizando...' : 'Minha localizacao'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMapOpen((open) => !open)}
            disabled={readOnly && !hasCoords}
            aria-expanded={mapOpen}
            aria-label={mapOpen ? 'Fechar mapa' : 'Abrir mapa'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
          >
            <MapPin size={14} />
            {mapOpen ? 'Fechar mapa' : 'Ver mapa'}
          </button>
        </div>
      </div>
      {error && <p className="mb-3 text-xs text-red-600">{error}</p>}
      {mapOpen && (
        <>
          {!readOnly && (
            <p className={hintClass}>Arraste o pino ate a casa. No celular, use Minha localizacao para marcar o ponto exato.</p>
          )}
          <MapCanvas
            height={height}
            center={center}
            marker={marker}
            markerDraggable={!readOnly}
            onMarkerDragEnd={onMarkerDragEnd}
          />
        </>
      )}
    </div>
  );
}
