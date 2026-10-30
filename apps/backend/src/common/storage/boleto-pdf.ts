import { StorageError } from './storage.error';

export type BoletoPdfLido =
  | { origem: 'arquivo'; buffer: Buffer; contentType: string }
  | { origem: 'externo' };

const DATA_URI = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i;

/**
 * Converte o valor gravado em invoices.boleto_pdf.
 * Data URI (Sicoob, Lytex, PDF interno) vira bytes.
 * URL http(s) (EFI, Asaas) nao e arquivo.
 */
export function lerBoletoPdf(valor: string | null | undefined): BoletoPdfLido {
  if (valor == null || String(valor).trim() === '') throw new StorageError('boleto vazio');
  const texto = String(valor).trim();
  if (/^https?:\/\//i.test(texto)) return { origem: 'externo' };
  const achado = DATA_URI.exec(texto);
  if (!achado) throw new StorageError('boleto em formato desconhecido');
  const contentType = achado[1].toLowerCase();
  const buffer = Buffer.from(achado[2].replace(/\s+/g, ''), 'base64');
  if (!buffer.length) throw new StorageError('boleto vazio');
  return { origem: 'arquivo', buffer, contentType };
}
