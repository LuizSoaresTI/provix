import { Injectable, Logger, Optional } from '@nestjs/common';
import axios from 'axios';
import { BoletoStorageWriter } from './boleto-storage-writer';

const TENTATIVAS = 3;
const TIMEOUT_MS = 4000;

/** Monta as URLs de PDF da Efi. A pagina sem .pdf e a de visualizacao caem no Cloudflare. */
export function candidatosPdfOficial(source: string): string[] {
  const raw = String(source || '').trim();
  if (!raw || (!raw.startsWith('http://') && !raw.startsWith('https://'))) return [];
  const urls: string[] = [];
  const push = (value: string) => {
    if (value && !urls.includes(value)) urls.push(value);
  };
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, '');
    if (host === 'download.sejaefi.com.br' || host === 'download.gerencianet.com.br') {
      const withoutV1 = path.replace(/^\/v1(?=\/)/, '');
      const withPdf = withoutV1.toLowerCase().endsWith('.pdf') ? withoutV1 : `${withoutV1}.pdf`;
      push(`https://download.sejaefi.com.br${withPdf}`);
    }
    if (host === 'visualizacao.gerencianet.com.br' || host === 'visualizacao.sejaefi.com.br') {
      const parts = path.split('/').filter(Boolean);
      const emissao = parts.indexOf('emissao');
      if (emissao >= 0 && parts[emissao + 1] && parts[emissao + 2]) {
        const carnet = parts[emissao + 1];
        const middle = parts[emissao + 2].replace(/^A4CL-/i, '');
        const charge = parts[emissao + 3];
        push(
          charge
            ? `https://download.sejaefi.com.br/${carnet}/${middle}/${charge}.pdf`
            : `https://download.sejaefi.com.br/${carnet}/${middle}.pdf`,
        );
      }
    }
  } catch {
    /* URL invalida — usa a original */
  }
  push(raw);
  return urls;
}

function pdfValido(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.subarray(0, 4).toString('utf8') === '%PDF';
}

function statusDe(error: unknown): number {
  const err = error as { response?: { status?: number } };
  return Number(err?.response?.status || 0);
}

@Injectable()
export class BoletoUrlArchiver {
  private readonly logger = new Logger(BoletoUrlArchiver.name);

  constructor(@Optional() private readonly writer?: BoletoStorageWriter) {}

  /** Baixa o PDF oficial e guarda no Garage. Nunca lanca. */
  async guardar(slug: string, invoiceId: number | string, atual?: string | null): Promise<boolean> {
    if (!this.writer) return false;
    if (await this.writer.jaGuardado(slug, invoiceId)) return true;
    const urls = candidatosPdfOficial(String(atual || ''));
    if (!urls.length) return false;
    for (const url of urls) {
      const buffer = await this.baixar(slug, invoiceId, url);
      if (!buffer) continue;
      const ok = await this.writer.gravarArquivo(slug, invoiceId, buffer);
      if (ok) return true;
    }
    return false;
  }

  private async baixar(slug: string, invoiceId: number | string, url: string): Promise<Buffer | null> {
    for (let attempt = 1; attempt <= TENTATIVAS; attempt += 1) {
      try {
        const res = await axios.get<ArrayBuffer>(url, {
          responseType: 'arraybuffer',
          timeout: TIMEOUT_MS,
          maxRedirects: 5,
          validateStatus: (status) => status >= 200 && status < 400,
          headers: {
            Accept: 'application/pdf,*/*',
            'User-Agent': 'Provix-ISP/boleto-arquivo',
          },
        });
        const buffer = Buffer.from(res.data);
        if (!pdfValido(buffer)) return null;
        return buffer;
      } catch (error) {
        const status = statusDe(error);
        const retry = status === 502 || status === 503 || status === 504 || status === 0;
        if (attempt >= TENTATIVAS || !retry) {
          this.logger.warn(
            `boleto oficial invoice=${invoiceId} provider=${slug} status=${status || 'rede'}`,
          );
          return null;
        }
        await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** (attempt - 1)));
      }
    }
    return null;
  }
}
