import { lookup } from 'node:dns/promises';
import { get as httpsGet } from 'node:https';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

export type GeocodingResult = {
  lat: number;
  lng: number;
  displayName: string;
};

type NominatimItem = {
  lat?: string;
  lon?: string;
  display_name?: string;
};

/**
 * Proxy de geocodificacao.
 * Trocar de provedor no futuro = alterar SOMENTE este arquivo
 * (nao controllers nem consumidores).
 * Provedor atual: Nominatim (OpenStreetMap), sem chave.
 * O uso publico aceita no maximo uma consulta por segundo.
 */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);
  private lastRequestAt = 0;
  private chain: Promise<void> = Promise.resolve();

  async searchAddress(query: string): Promise<GeocodingResult | null> {
    const q = (query || '').trim();
    if (!q) return null;

    await this.schedule();

    const params = new URLSearchParams({
      q,
      format: 'jsonv2',
      limit: '1',
      countrycodes: 'br',
      addressdetails: '0',
    });

    let payload: NominatimItem[];
    try {
      const response = await this.requestIpv4(`/search?${params.toString()}`);
      if (response.status === 429 || response.status < 200 || response.status >= 300) {
        this.logger.warn(`Geocoding HTTP ${response.status}`);
        throw new ServiceUnavailableException('Nao foi possivel consultar o endereco no momento.');
      }
      payload = JSON.parse(response.body) as NominatimItem[];
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      this.logger.warn('Falha ao consultar geocodificacao');
      throw new ServiceUnavailableException('Nao foi possivel consultar o endereco no momento.');
    }

    const first = Array.isArray(payload) ? payload[0] : undefined;
    const lat = Number(first?.lat);
    const lng = Number(first?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    return {
      lat,
      lng,
      displayName: first?.display_name || q,
    };
  }

  private requestIpv4(path: string): Promise<{ status: number; body: string }> {
    const host = 'nominatim.openstreetmap.org';
    return lookup(host, { family: 4 }).then(
      ({ address }) =>
        new Promise((resolve, reject) => {
          const req = httpsGet(
            {
              host: address,
              servername: host,
              path,
              headers: {
                Host: host,
                Accept: 'application/json',
                'Accept-Language': 'pt-BR',
                'User-Agent': 'ProvixISP/1.0 (https://app.provixisp.com.br)',
              },
              timeout: 8000,
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk: Buffer) => chunks.push(chunk));
              res.on('end', () => {
                resolve({
                  status: res.statusCode || 0,
                  body: Buffer.concat(chunks).toString('utf8'),
                });
              });
            },
          );
          req.on('timeout', () => {
            req.destroy();
            reject(new Error('timeout'));
          });
          req.on('error', reject);
        }),
    );
  }

  private schedule(): Promise<void> {
    const run = this.chain.then(async () => {
      const elapsed = Date.now() - this.lastRequestAt;
      if (elapsed < 1100) {
        await new Promise((resolve) => setTimeout(resolve, 1100 - elapsed));
      }
      this.lastRequestAt = Date.now();
    });
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
