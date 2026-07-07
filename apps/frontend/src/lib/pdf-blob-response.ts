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

export function createPdfObjectUrl(blob: Blob): string {
  return URL.createObjectURL(blob);
}

export function revokePdfObjectUrl(url: string | null | undefined) {
  if (url?.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}
