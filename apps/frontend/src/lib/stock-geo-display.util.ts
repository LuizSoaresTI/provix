export function hasInstallGeo(
  latitude?: string | number | null,
  longitude?: string | number | null,
): boolean {
  if (latitude == null || longitude == null || latitude === '' || longitude === '') {
    return false;
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function formatInstallGeoCoords(
  latitude: string | number,
  longitude: string | number,
): string {
  return `${Number(latitude).toFixed(6)}, ${Number(longitude).toFixed(6)}`;
}

export function googleMapsInstallUrl(
  latitude: string | number,
  longitude: string | number,
): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(String(latitude))},${encodeURIComponent(String(longitude))}`;
}
