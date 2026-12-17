'use client';

import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { useTheme } from 'next-themes';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

type LatLng = { lat: number; lng: number };

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const markerIcon = L.divIcon({
  className: 'provix-map-pin',
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  html: `
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="42" viewBox="0 0 32 42" aria-hidden="true">
      <path fill="#CE181B" stroke="#ffffff" stroke-width="2" d="M16 1.5C8.55 1.5 2.5 7.4 2.5 14.7c0 9.2 11.2 24.2 13.5 26.3 2.3-2.1 13.5-17.1 13.5-26.3C29.5 7.4 23.45 1.5 16 1.5z"/>
      <circle cx="16" cy="14.5" r="5.2" fill="#ffffff"/>
    </svg>
  `,
});

function Recenter({ center }: { center: LatLng }) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    map.setView([center.lat, center.lng], 16);
  }, [center.lat, center.lng, map]);
  return null;
}

function MapClickHandler({
  enabled,
  onPick,
}: {
  enabled: boolean;
  onPick: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(event) {
      if (!enabled) return;
      onPick(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

type MapOsmCanvasProps = {
  height: string;
  center: LatLng;
  marker: LatLng;
  markerDraggable: boolean;
  onMarkerDragEnd: (lat: number, lng: number) => void;
};

export default function MapOsmCanvas({
  height,
  center,
  marker,
  markerDraggable,
  onMarkerDragEnd,
}: MapOsmCanvasProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-black/[0.08] dark:border-white/10 ${
        isDark ? 'provix-map-dark' : 'provix-map-light'
      }`}
      style={{ height, width: '100%', backgroundColor: isDark ? '#111215' : '#F5F6F8' }}
    >
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={16}
        maxZoom={19}
        style={{ width: '100%', height: '100%' }}
        scrollWheelZoom
      >
        <TileLayer attribution={OSM_ATTRIBUTION} url={OSM_TILE_URL} maxZoom={19} />
        <Recenter center={center} />
        <MapClickHandler enabled={markerDraggable} onPick={onMarkerDragEnd} />
        <Marker
          position={[marker.lat, marker.lng]}
          icon={markerIcon}
          draggable={markerDraggable}
          eventHandlers={{
            dragend: (event) => {
              const pos = (event.target as L.Marker).getLatLng();
              onMarkerDragEnd(pos.lat, pos.lng);
            },
          }}
        />
      </MapContainer>
    </div>
  );
}
