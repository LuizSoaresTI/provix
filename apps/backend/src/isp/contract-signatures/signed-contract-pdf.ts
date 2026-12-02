import { createHash } from 'crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export type SignedPhoto = {
  label: string;
  hash: string;
  buffer: Buffer;
  mime: string;
};

export type SignedContractInput = {
  contractPdf: Buffer;
  comodatoPdf?: Buffer | null;
  providerName: string;
  providerCnpj: string | null;
  clientName: string;
  clientDocument: string | null;
  contractId: number;
  token: string;
  status: 'pending' | 'submitted' | 'signed' | 'rejected';
  channel: string | null;
  destination: string | null;
  signedAt: Date | string | null;
  signerIp: string | null;
  signerUserAgent: string | null;
  photos: SignedPhoto[];
};

const NAVY = rgb(0.1, 0.16, 0.32);
const MUTED = rgb(0.25, 0.27, 0.32);
const RED = rgb(0.75, 0.08, 0.08);

function formatWhen(value: Date | string | null): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Fortaleza',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(date)
    .replace(',', '');
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function wrap(font: { widthOfTextAtSize: (text: string, size: number) => number }, text: string, size: number, maxWidth: number): string[] {
  const source = String(text || '').replace(/\s+/g, ' ').trim();
  if (!source) return [];
  const lines: string[] = [];
  let current = '';
  const push = (value: string) => {
    if (value) lines.push(value);
  };
  for (const word of source.split(' ')) {
    const pieces: string[] = [];
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      pieces.push(word);
    } else {
      let chunk = '';
      for (const char of word) {
        const next = chunk + char;
        if (chunk && font.widthOfTextAtSize(next, size) > maxWidth) {
          pieces.push(chunk);
          chunk = char;
        } else {
          chunk = next;
        }
      }
      pieces.push(chunk);
    }
    for (const piece of pieces) {
      const next = current ? `${current} ${piece}` : piece;
      if (current && font.widthOfTextAtSize(next, size) > maxWidth) {
        push(current);
        current = piece;
      } else {
        current = next;
      }
    }
  }
  push(current);
  return lines;
}

async function appendPdf(target: PDFDocument, source: Buffer) {
  const doc = await PDFDocument.load(source, { ignoreEncryption: true });
  const pages = await target.copyPages(doc, doc.getPageIndices());
  pages.forEach((page) => target.addPage(page));
}

async function embedPhoto(doc: PDFDocument, photo: SignedPhoto) {
  if (photo.mime === 'image/png') return doc.embedPng(photo.buffer);
  if (photo.mime === 'image/jpeg') return doc.embedJpg(photo.buffer);
  return null;
}

export async function buildSignedContractPdf(input: SignedContractInput): Promise<Buffer> {
  const doc = await PDFDocument.create();
  await appendPdf(doc, input.contractPdf);
  if (input.comodatoPdf?.length) await appendPdf(doc, input.comodatoPdf);

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595.28, 841.89]);
  const width = page.getWidth();
  let y = 790;
  const left = 42;
  const maxWidth = width - left * 2;

  const title = (text: string, size: number) => {
    page.drawText(text, { x: left, y, size, font: bold, color: NAVY });
    y -= size + 8;
  };
  const line = (text: string, size = 9) => {
    const rows = wrap(font, text, size, maxWidth);
    if (!rows.length) return;
    for (const row of rows) {
      page.drawText(row, { x: left, y, size, font, color: MUTED });
      y -= size + 4;
    }
  };

  title('Relatório de Assinaturas', 18);
  line(`Documento: ${input.token}`, 9);
  line(`Última atualização: ${formatWhen(input.signedAt) || formatWhen(new Date())}`, 9);
  y -= 10;
  title('Assinaturas', 14);
  page.drawText(input.clientName || 'Cliente', { x: left, y, size: 11, font: bold, color: NAVY });
  y -= 16;
  line(`CPF: ${input.clientDocument || ''}`);
  line(`Assinou: ${input.status === 'signed' ? 'Sim' : 'Aguardando conferência'}`);
  line(`Contrato: ${input.contractId}`);
  line(`Token da assinatura: ${input.token}`);
  line(`Data da assinatura: ${formatWhen(input.signedAt)}`);
  line(`Modo de autenticação: ${input.channel === 'email' ? 'E-mail' : input.channel === 'whatsapp' ? 'WhatsApp' : ''}`);
  line(`Contato: ${input.destination || ''}`);
  line(`IP: ${input.signerIp || ''}`);
  line(`Dispositivo: ${input.signerUserAgent || ''}`);
  line(`Hash do documento original (SHA 256): ${sha256(input.contractPdf)}`);
  for (const photo of input.photos) {
    line(`Hash da ${photo.label.toLowerCase()} (SHA 256): ${photo.hash}`);
  }
  y -= 6;
  for (const photo of input.photos) {
    line(`* ${photo.label} anexada na próxima página`);
  }

  if (input.status === 'signed') {
    const stamp = [
      `Assinado eletronicamente em: ${formatWhen(input.signedAt)}`,
      `Por: ${input.providerName}`,
      input.providerCnpj ? `CNPJ: ${input.providerCnpj}` : '',
    ].filter(Boolean);
    const stampSize = 11;
    const stampWidth = 280;
    const rows = stamp.flatMap((row) => wrap(bold, row, stampSize, stampWidth));
    let stampY = 48 + rows.length * 16;
    for (const row of rows) {
      const textWidth = bold.widthOfTextAtSize(row, stampSize);
      page.drawText(row, {
        x: width - left - textWidth,
        y: stampY,
        size: stampSize,
        font: bold,
        color: RED,
      });
      stampY -= 16;
    }
  }

  const annex = doc.addPage([595.28, 841.89]);
  let photoY = 790;
  const maxPhotoWidth = width - 84;
  const slotHeight = input.photos.length > 1 ? 300 : 620;
  for (const photo of input.photos) {
    const image = await embedPhoto(doc, photo);
    if (!image) {
      annex.drawText(`${photo.label}: formato de imagem não suportado no PDF.`, {
        x: 42,
        y: photoY,
        size: 10,
        font,
        color: MUTED,
      });
      photoY -= 28;
      continue;
    }
    const scale = Math.min(maxPhotoWidth / image.width, slotHeight / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    photoY -= drawHeight;
    annex.drawImage(image, { x: 42, y: photoY, width: drawWidth, height: drawHeight });
    photoY -= 16;
    annex.drawText(`${photo.label}: ${input.clientName}`, {
      x: 42,
      y: photoY,
      size: 10,
      font: bold,
      color: NAVY,
    });
    photoY -= 14;
    annex.drawText(photo.hash, { x: 42, y: photoY, size: 8, font, color: MUTED });
    photoY -= 22;
  }

  annex.drawText(`Este anexo é parte do documento: ${input.token}`, {
    x: 42,
    y: 48,
    size: 10,
    font: bold,
    color: NAVY,
  });
  annex.drawText(sha256(input.contractPdf), { x: 42, y: 34, size: 8, font, color: MUTED });

  return Buffer.from(await doc.save());
}
