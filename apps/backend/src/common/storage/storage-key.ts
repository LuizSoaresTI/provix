import { StorageKeyError } from './storage.error';

export const STORAGE_TIPOS = ['boletos', 'documentos', 'comprovantes'] as const;
export type StorageTipo = (typeof STORAGE_TIPOS)[number];

const SLUG = /^[A-Za-z0-9_-]+$/;
const EXT = /^[a-z0-9]{1,10}$/;
const CHAVE = new RegExp(
  `^[A-Za-z0-9_-]+/(${STORAGE_TIPOS.join('|')})/\\d{4}/\\d{2}/[1-9]\\d{0,9}(?:-[a-z0-9]{1,20})?\\.[a-z0-9]{1,10}$`,
);

export function validarSlug(slug: string): boolean {
  return typeof slug === 'string' && !slug.includes('..') && !slug.includes('/') && !slug.includes('\\') && SLUG.test(slug);
}

export function validarChave(key: string): boolean {
  return typeof key === 'string' && key.length <= 255 && !key.includes('..') && CHAVE.test(key);
}

function anoMes(data: Date): { ano: string; mes: string } {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Fortaleza',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(data);
  const ano = partes.find((parte) => parte.type === 'year')?.value;
  const mes = partes.find((parte) => parte.type === 'month')?.value;
  if (!ano || !mes) throw new StorageKeyError('data invalida');
  return { ano, mes };
}

const SUFIXO = /^[a-z0-9]{1,20}$/;

export function buildStorageKey(
  providerSlug: string,
  tipo: string,
  id: number | string,
  data: Date,
  extensao: string,
  sufixo?: string,
): string {
  if (!validarSlug(providerSlug)) throw new StorageKeyError('slug invalido');
  if (!STORAGE_TIPOS.includes(tipo as StorageTipo)) throw new StorageKeyError('tipo invalido');
  const numero = typeof id === 'number' ? id : Number(id);
  if (!Number.isInteger(numero) || numero < 1 || numero > 4294967295) {
    throw new StorageKeyError('id invalido');
  }
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) throw new StorageKeyError('data invalida');
  const ext = String(extensao || '').toLowerCase();
  if (ext.includes('.') || ext.includes('/') || !EXT.test(ext)) throw new StorageKeyError('extensao invalida');
  const extra = String(sufixo || '').trim().toLowerCase();
  if (extra && !SUFIXO.test(extra)) throw new StorageKeyError('sufixo invalido');
  const { ano, mes } = anoMes(data);
  const key = `${providerSlug}/${tipo}/${ano}/${mes}/${numero}${extra ? `-${extra}` : ''}.${ext}`;
  if (!validarChave(key)) throw new StorageKeyError('chave invalida');
  return key;
}
