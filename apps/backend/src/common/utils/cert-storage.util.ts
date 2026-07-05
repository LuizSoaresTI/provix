import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException } from '@nestjs/common';
import { getCertsDir } from '../paths';

export type GatewayCertKind = 'efi' | 'sicoob';

const CERT_PREFIX: Record<GatewayCertKind, string> = {
  efi: 'efi_cert',
  sicoob: 'sicoob_cert',
};

const CERT_EXT: Record<GatewayCertKind, string> = {
  efi: 'p12',
  sicoob: 'pfx',
};

/** Salva certificado de gateway em certs/{slug}/{accountId}/{tipo}_cert_{timestamp}.{ext}. */
export function saveGatewayCertFile(
  slug: string,
  accountId: number,
  kind: GatewayCertKind,
  buffer: Buffer,
): string {
  try {
    const certDir = getCertsDir(slug, accountId);
    const certPath = path.join(
      certDir,
      `${CERT_PREFIX[kind]}_${Date.now()}.${CERT_EXT[kind]}`,
    );
    fs.writeFileSync(certPath, buffer);
    return certPath;
  } catch {
    throw new BadRequestException('Falha ao salvar certificado no servidor');
  }
}
