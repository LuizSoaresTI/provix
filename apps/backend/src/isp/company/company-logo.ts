import { BadRequestException } from '@nestjs/common';
import sharp = require('sharp');

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_SIDE = 4096;
const sizes = {
  logo: [576, 144], // 4x o espaço de 144 × 36 do menu.
  'logo-collapsed': [128, 128],
  'logo-print': [2048, 2048],
} as const;

export type LogoKind = keyof typeof sizes;

export async function prepareCompanyLogo(file: Express.Multer.File, kind: LogoKind) {
  const input = file?.buffer;
  if (!input?.length || input.length > MAX_LOGO_BYTES) {
    throw new BadRequestException('Envie uma imagem de até 2 MB.');
  }
  const format = file.originalname.toLowerCase().split('.').pop();
  const png = format === 'png' && file.mimetype === 'image/png';
  const svg = format === 'svg' && file.mimetype === 'image/svg+xml';
  if (!png && !svg) throw new BadRequestException('Use apenas arquivos PNG ou SVG.');
  if (svg) {
    const text = input.toString('utf8');
    if (!/<svg[\s>]/i.test(text) || /\0|<!DOCTYPE|<!ENTITY|<script|<foreignObject|<image\b|@import|\son\w+\s*=|\bhref\s*=\s*["'](?!#)/i.test(text)) {
      throw new BadRequestException('Use um SVG estático sem scripts ou imagens incorporadas.');
    }
  }
  try {
    const image = sharp(input, { limitInputPixels: MAX_SIDE ** 2, failOn: 'warning' });
    const meta = await image.metadata();
    if (meta.format !== format || !meta.width || !meta.height || (meta.pages || 1) > 1) {
      throw new BadRequestException('O conteúdo não corresponde a um PNG ou SVG estático.');
    }
    if (meta.width > MAX_SIDE || meta.height > MAX_SIDE) {
      throw new BadRequestException('A imagem deve ter até 4096 px por lado.');
    }
    const [width, height] = sizes[kind];
    // Nunca publicar o SVG original ou metadados fornecidos pelo usuário.
    return await image.resize(width, height, { fit: 'inside', withoutEnlargement: !svg }).png().toBuffer();
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw new BadRequestException('Imagem inválida. Envie um PNG ou SVG de até 4096 px por lado.');
  }
}
