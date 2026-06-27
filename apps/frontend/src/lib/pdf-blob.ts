import { useEffect, useState } from 'react';

/** Converte data URI ou base64 puro em blob URL para exibir PDF no navegador. */
export function pdfSourceToBlobUrl(source: string): string | null {
  if (!source) return null;
  if (
    source.startsWith('blob:') ||
    source.startsWith('http://') ||
    source.startsWith('https://')
  ) {
    return source;
  }

  let base64 = source;
  if (source.startsWith('data:')) {
    const marker = 'base64,';
    const idx = source.indexOf(marker);
    if (idx === -1) return null;
    base64 = source.slice(idx + marker.length);
  }

  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  } catch {
    return null;
  }
}

export function downloadPdfFromSource(source: string, filename: string): boolean {
  const url = pdfSourceToBlobUrl(source);
  if (!url) return false;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  if (url.startsWith('blob:')) {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return true;
}

export function usePdfDisplayUrl(source?: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!source) {
      setUrl(null);
      return;
    }

    const displayUrl = pdfSourceToBlobUrl(source);
    setUrl(displayUrl);

    return () => {
      if (displayUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(displayUrl);
      }
    };
  }, [source]);

  return url;
}
