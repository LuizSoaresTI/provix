import * as forge from 'node-forge';
import { PDFDocument } from 'pdf-lib';
import { plainAddPlaceholder } from '@signpdf/placeholder-plain';
import { P12Signer } from '@signpdf/signer-p12';
import signpdf from '@signpdf/signpdf';

export type A1CertificateInfo = {
  subject: string;
  notAfter: Date;
};

export function readA1Certificate(buffer: Buffer, password: string): A1CertificateInfo {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(buffer.toString('binary')));
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
  } catch {
    throw new Error('A senha nao abre o certificado A1.');
  }

  const bags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
  const cert = bags[0]?.cert;
  if (!cert) throw new Error('O arquivo nao e um certificado A1 valido.');

  const now = new Date();
  if (cert.validity.notAfter.getTime() <= now.getTime()) {
    throw new Error('O certificado A1 esta vencido.');
  }
  if (cert.validity.notBefore.getTime() > now.getTime()) {
    throw new Error('O certificado A1 ainda nao esta valido.');
  }

  const cn = cert.subject.getField('CN');
  const subject = String(cn?.value || cert.subject.attributes.map((attr) => attr.value).join(', ') || 'Certificado A1').slice(0, 255);
  return { subject, notAfter: cert.validity.notAfter };
}

export async function signPdfWithA1(
  pdf: Buffer,
  p12: Buffer,
  password: string,
  meta: { name: string; reason: string; location: string; contactInfo: string },
): Promise<Buffer> {
  const source = await PDFDocument.load(pdf);
  const classic = Buffer.from(await source.save({ useObjectStreams: false }));
  const prepared = plainAddPlaceholder({
    pdfBuffer: classic,
    reason: meta.reason,
    contactInfo: meta.contactInfo || ' ',
    name: meta.name || 'Provix',
    location: meta.location || ' ',
    signatureLength: 32768,
  });
  const signer = new P12Signer(p12, { passphrase: password });
  const signed = await signpdf.sign(prepared, signer);
  return Buffer.from(signed);
}
