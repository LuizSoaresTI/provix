import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type GeocodingResult = {
  lat: number;
  lng: number;
  displayName: string;
};

/**
 * Proxy de geocodificacao.
 * Trocar de provedor no futuro = alterar SOMENTE este arquivo
 * (nao controllers nem consumidores).
 * Provedor atual: Google Geocoding API.
 */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);

  constructor(private readonly configService: ConfigService) {}

  async searchAddress(query: string): Promise<GeocodingResult | null> {
    const q = (query || '').trim();
    if (!q) return null;

    const apiKey = this.configService.get<string>('GOOGLE_GEOCODING_API_KEY')?.trim();
    if (!apiKey) {
      this.logger.warn('Geocodificacao indisponivel: chave nao configurada');
      return null;
    }

    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', q);
    url.searchParams.set('region', 'br');
    url.searchParams.set('language', 'pt-BR');
    url.searchParams.set('key', apiKey);

    let payload: { status?: string; results?: Array<{
      formatted_address?: string;
      geometry?: { location?: { lat?: number; lng?: number } };
    }> };
    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        this.logger.warn(`Geocoding HTTP ${response.status}`);
        throw new ServiceUnavailableException('Nao foi possivel consultar o endereco no momento.');
      }
      payload = await response.json();
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      this.logger.warn('Falha ao consultar geocodificacao');
      throw new ServiceUnavailableException('Nao foi possivel consultar o endereco no momento.');
    }

    const status = payload?.status || 'UNKNOWN_ERROR';

    if (status === 'OK') {
      const first = payload.results?.[0];
      const lat = first?.geometry?.location?.lat;
      const lng = first?.geometry?.location?.lng;
      if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        return null;
      }
      return {
        lat,
        lng,
        displayName: first.formatted_address || q,
      };
    }

    if (status === 'ZERO_RESULTS' || status === 'INVALID_REQUEST') {
      return null;
    }

    this.logger.warn(`Geocoding status=${status}`);
    if (status === 'OVER_QUERY_LIMIT' || status === 'UNKNOWN_ERROR') {
      throw new ServiceUnavailableException('Nao foi possivel consultar o endereco no momento.');
    }
    // REQUEST_DENIED e demais: nao vazar detalhe do provedor
    throw new ServiceUnavailableException('Geocodificacao indisponivel.');
  }
}
