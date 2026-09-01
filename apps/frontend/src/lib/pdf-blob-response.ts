import type { AxiosResponse } from 'axios';

export async function blobFromApiResponse(response: AxiosResponse<Blob>): Promise<Blob> {
  const blob =
    response.data instanceof Blob
      ? response.data
      : new Blob([response.data], { type: 'application/pdf' });

  if (blob.type.includes('json') || blob.size < 50) {
    const text = await blob.text();
    let message = 'Nao foi possivel gerar o PDF.';
    try {
      const parsed = JSON.parse(text) as { message?: string };
      if (parsed.message) message = parsed.message;
    } catch {
      /* resposta nao-JSON */
    }
    throw new Error(message);
  }

  return blob;
}

export async function apiErrorMessage(error: unknown, fallback: string): Promise<string> {
  const err = error as {
    message?: string;
    response?: { data?: Blob | { message?: string | string[] } };
  };
  const data = err.response?.data;
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text) as { message?: string | string[] };
      const msg = Array.isArray(parsed.message) ? parsed.message.join(' ') : parsed.message;
      if (msg) return msg;
    } catch {
      /* ignore */
    }
  }
  if (data && typeof data === 'object' && !(data instanceof Blob) && 'message' in data) {
    const msg = data.message;
    if (Array.isArray(msg)) return msg.join(' ');
    if (typeof msg === 'string' && msg.trim()) return msg;
    if (msg && typeof msg === 'object') return JSON.stringify(msg);
  }
  if (err.message && !/^Request failed with status code \d+$/i.test(err.message)) {
    return err.message;
  }
  return fallback;
}

export function createPdfObjectUrl(blob: Blob): string {
  return URL.createObjectURL(blob);
}

export function revokePdfObjectUrl(url: string | null | undefined) {
  if (url?.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}
