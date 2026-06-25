const HIGH_ACCURACY_TIMEOUT_MS = 5000;
const NETWORK_ACCURACY_TIMEOUT_MS = 8000;

export type InstallGeoCaptureResult = {
  latitude?: number;
  longitude?: number;
  /** Aviso discreto — instalacao segue sem coordenadas */
  warning?: string;
  /** true quando latitude/longitude foram obtidas em alguma tentativa */
  succeeded?: boolean;
};

type GeoPosition = {
  latitude: number;
  longitude: number;
};

function attemptGetPosition(
  enableHighAccuracy: boolean,
  timeoutMs: number,
): Promise<GeoPosition | null> {
  return new Promise((resolve) => {
    let settled = false;

    const finish = (result: GeoPosition | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);

    navigator.geolocation!.getCurrentPosition(
      (position) => {
        finish({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      () => finish(null),
      {
        enableHighAccuracy,
        timeout: timeoutMs,
        maximumAge: 0,
      },
    );
  });
}

/**
 * Solicita geolocalizacao do navegador para a acao instalar_cliente.
 * Tentativa 1: alta precisao (GPS). Tentativa 2: rede/Wi-Fi se a primeira falhar.
 * Nunca rejeita — retorna warning em caso de falha total; instalacao segue sem coords.
 */
export async function captureInstallGeoPosition(
  highAccuracyTimeoutMs = HIGH_ACCURACY_TIMEOUT_MS,
): Promise<InstallGeoCaptureResult> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      warning: 'Localizacao nao disponivel neste ambiente.',
      succeeded: false,
    };
  }

  if (!navigator.geolocation?.getCurrentPosition) {
    return {
      warning: 'Este navegador nao suporta geolocalizacao.',
      succeeded: false,
    };
  }

  const highAccuracy = await attemptGetPosition(true, highAccuracyTimeoutMs);
  if (highAccuracy) {
    return { ...highAccuracy, succeeded: true };
  }

  const networkBased = await attemptGetPosition(false, NETWORK_ACCURACY_TIMEOUT_MS);
  if (networkBased) {
    return { ...networkBased, succeeded: true };
  }

  return {
    warning:
      'Localizacao nao capturada. A instalacao sera registrada sem coordenadas.',
    succeeded: false,
  };
}
