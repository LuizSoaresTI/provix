import { MapPin } from 'lucide-react';
import {
  formatInstallGeoCoords,
  googleMapsInstallUrl,
  hasInstallGeo,
} from '@/lib/stock-geo-display.util';

type Props = {
  latitude?: string | number | null;
  longitude?: string | number | null;
  label?: string;
  showCoords?: boolean;
  className?: string;
};

export default function StockInstallGeoLink({
  latitude,
  longitude,
  label = 'Ver no mapa',
  showCoords = true,
  className = '',
}: Props) {
  if (!hasInstallGeo(latitude, longitude)) {
    return <span className="text-gray-500">—</span>;
  }

  const coords = formatInstallGeoCoords(latitude!, longitude!);

  return (
    <span className={`inline-flex flex-wrap items-center gap-x-2 gap-y-1 ${className}`}>
      <a
        href={googleMapsInstallUrl(latitude!, longitude!)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-[#DC2626] hover:underline"
      >
        <MapPin size={12} />
        {label}
      </a>
      {showCoords && (
        <span className="font-mono text-xs text-gray-500">{coords}</span>
      )}
    </span>
  );
}
