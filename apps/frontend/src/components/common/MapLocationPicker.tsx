'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { GoogleMap, Marker, useJsApiLoader } from '@react-google-maps/api';
import { MapPin } from 'lucide-react';
import { searchGeocode } from '@/lib/isp-api';

const NATAL_CENTER = { lat: -5.79, lng: -35.21 };
const DEFAULT_HEIGHT = '320px';
const GEOCODE_DEBOUNCE_MS = 500;

const MAP_OPTIONS = {
  streetViewControl: false,
  mapTypeControl: false,
  fullscreenControl: true,
  clickableIcons: false,
};

export type MapLocationPickerProps = {
  addressQuery?: string;
  initialLat?: number;
  initialLng?: number;
  onChange: (lat: number, lng: number) => void;
  height?: string;
};

type LatLng = { lat: number; lng: number };

function parseCoords(lat?: number, lng?: number): LatLng | null {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

export default function MapLocationPicker({
  addressQuery,
  initialLat,
  initialLng,
  onChange,
  height = DEFAULT_HEIGHT,
}: MapLocationPickerProps) {
  const mapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'provix-google-maps',
    googleMapsApiKey: mapsKey,
    language: 'pt-BR',
    region: 'BR',
  });

  const saved = parseCoords(initialLat, initialLng);
  const [center, setCenter] = useState<LatLng>(saved ?? NATAL_CENTER);
  const [marker, setMarker] = useState<LatLng>(saved ?? NATAL_CENTER);
  const [geocoding, setGeocoding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const skipFirstQuery = useRef(!!saved);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeq = useRef(0);

  const applyPosition = useCallback((lat: number, lng: number, notify: boolean) => {
    const next = { lat, lng };
    setCenter(next);
    setMarker(next);
    if (notify) onChangeRef.current(lat, lng);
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
        const { data } = await searchGeocode(q);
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
  }, [addressQuery, geocodeAddress]);

  const onMarkerDragEnd = (event: { latLng?: { lat: () => number; lng: () => number } | null }) => {
    const lat = event.latLng?.lat();
    const lng = event.latLng?.lng();
    if (typeof lat !== 'number' || typeof lng !== 'number') return;
    setMarker({ lat, lng });
    setError(null);
    onChangeRef.current(lat, lng);
  };

  const mapsReady = isLoaded && !!mapsKey && !loadError;

  return (
    <div className="provix-card">
      <h3 className="provix-card-title">
        <MapPin size={16} className="provix-card-title-icon" />
        Localizacao no mapa
      </h3>
      <p className="mb-3 text-xs text-[var(--muted-foreground)]">
        O pino segue o endereco digitado. Arraste para ajustar a posicao exata.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void geocodeAddress(addressQuery || '')}
          disabled={geocoding}
          className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:hover:bg-gray-800"
        >
          {geocoding ? 'Buscando...' : 'Buscar endereco no mapa'}
        </button>
        <span className="text-xs text-[var(--muted-foreground)]">
          {marker.lat.toFixed(6)}, {marker.lng.toFixed(6)}
        </span>
      </div>
      {error && (
        <p className="mb-3 text-xs text-red-600 dark:text-red-400">{error}</p>
      )}
      <div
        className="relative overflow-hidden rounded-lg border border-[var(--border)]"
        style={{ height, width: '100%' }}
      >
        {mapsReady ? (
          <GoogleMap
            mapContainerStyle={{ width: '100%', height: '100%' }}
            center={center}
            zoom={16}
            options={MAP_OPTIONS}
          >
            <Marker position={marker} draggable onDragEnd={onMarkerDragEnd} />
          </GoogleMap>
        ) : (
          <div className="flex h-full items-center justify-center bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
            {loadError || !mapsKey
              ? 'Mapa indisponivel no momento.'
              : 'Carregando mapa...'}
          </div>
        )}
        {geocoding && mapsReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/20 text-xs font-medium text-white">
            Buscando endereco...
          </div>
        )}
      </div>
    </div>
  );
}
