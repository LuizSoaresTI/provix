import * as crypto from 'crypto';
import { InternalServerErrorException } from '@nestjs/common';

const HEX_RE = /^[0-9a-f]{64}$/i;

function getTotpKey(): Buffer {
  const raw = String(process.env.TOTP_ENCRYPTION_KEY || '').trim();
  if (!HEX_RE.test(raw)) {
    throw new InternalServerErrorException('TOTP nao configurado');
  }
  return Buffer.from(raw, 'hex');
}

/** AES-256-GCM. Formato: ivHex:tagHex:cipherHex */
export function encryptTotpSecret(plain: string): string {
  const key = getTotpKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptTotpSecret(payload: string): string {
  const key = getTotpKey();
  const parts = String(payload || '').split(':');
  if (parts.length !== 3) {
    throw new InternalServerErrorException('Segredo TOTP invalido');
  }
  const [ivHex, tagHex, cipherHex] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(cipherHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}
