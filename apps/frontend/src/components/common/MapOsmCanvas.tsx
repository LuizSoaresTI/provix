'use client';

import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

type LatLng = { lat: number; lng: number };

const markerIcon = L.divIcon({
  className: 'provix-map-pin',
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  html: `
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="42" viewBox="0 0 32 42" aria-hidden="true">
      <path fill="#DC2626" stroke="#ffffff" stroke-width="2" d="M16 1.5C8.55 1.5 2.5 7.4 2.5 14.7c0 9.2 11.2 24.2 13.5 26.3 2.3-2.1 13.5-17.1 13.5-26.3C29.5 7.4 23.45 1.5 16 1.5z"/>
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
  return (
    <div className="relative overflow-hidden rounded-lg border border-gray-200" style={{ height, width: '100%' }}>
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={16}
        style={{ width: '100%', height: '100%' }}
        scrollWheelZoom
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Recenter center={center} />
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
