import * as fs from 'fs';
import * as tls from 'tls';
import { BadRequestException } from '@nestjs/common';

/** Valida se a senha abre o arquivo PKCS#12 (.pfx/.p12). */
export function verifyPfxPassword(certPath: string, password: string): void {
  if (!fs.existsSync(certPath)) {
    throw new BadRequestException('Certificado Sicoob nao encontrado no servidor');
  }
  const pfx = fs.readFileSync(certPath);
  try {
    tls.createSecureContext({ pfx, passphrase: password || '' });
  } catch {
    throw new BadRequestException(
      'A senha informada nao abre o arquivo .pfx enviado. Use a mesma senha definida ao baixar o certificado no portal Sicoob.',
    );
  }
}
