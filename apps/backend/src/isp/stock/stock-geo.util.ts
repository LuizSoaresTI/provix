import { Logger } from '@nestjs/common';

const logger = new Logger('StockGeo');

export type ParsedInstallGeo = {
  install_latitude: string | null;
  install_longitude: string | null;
};

function isValidLatitude(value: number): boolean {
  return !Number.isNaN(value) && value >= -90 && value <= 90;
}

function isValidLongitude(value: number): boolean {
  return !Number.isNaN(value) && value >= -180 && value <= 180;
}

/**
 * Valida latitude/longitude opcionais da instalacao.
 * Retorna NULL para ambos se ausentes, incompletos ou fora da faixa plausivel.
 */
export function parseInstallGeoCoords(
  latitude?: number | null,
  longitude?: number | null,
  context = 'instalar_cliente',
): ParsedInstallGeo {
  if (latitude == null && longitude == null) {
    return { install_latitude: null, install_longitude: null };
  }

  if (latitude == null || longitude == null) {
    logger.warn(
      `Coordenadas de instalacao incompletas ignoradas (${context}): latitude=${latitude}, longitude=${longitude}`,
    );
    return { install_latitude: null, install_longitude: null };
  }

  const lat = Number(latitude);
  const lng = Number(longitude);

  if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
    logger.warn(
      `Coordenadas de instalacao fora da faixa ignoradas (${context}): latitude=${latitude}, longitude=${longitude}`,
    );
    return { install_latitude: null, install_longitude: null };
  }

  return {
    install_latitude: lat.toFixed(7),
    install_longitude: lng.toFixed(7),
  };
}
