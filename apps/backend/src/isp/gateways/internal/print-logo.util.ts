import { existsSync, readFileSync } from 'fs';
import { extname, join } from 'path';
import { PNG } from 'pngjs';
import { getProvixRoot } from '../../../common/paths';

function loadLogoBuffer(src?: string): Buffer | null {
  if (!src) return null;
  if (src.startsWith('data:image/png')) {
    const comma = src.indexOf(',');
    return Buffer.from(src.slice(comma + 1), 'base64');
  }
  if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:')) {
    return null;
  }
  const rel = src.startsWith('/') ? src.slice(1) : src;
  const filePath = join(getProvixRoot(), rel);
  if (!existsSync(filePath)) return null;
  if (extname(filePath).toLowerCase() !== '.png') return null;
  return readFileSync(filePath);
}

function colorDist(r: number, g: number, b: number, br: number, bg: number, bb: number): number {
  const dr = r - br;
  const dg = g - bg;
  const db = b - bb;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function sampleBackground(png: PNG): { r: number; g: number; b: number } {
  const pts = [
    [2, 2],
    [png.width - 3, 2],
    [2, png.height - 3],
    [png.width - 3, png.height - 3],
    [Math.floor(png.width / 2), 2],
    [2, Math.floor(png.height / 2)],
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const [x, y] of pts) {
    if (x < 0 || y < 0 || x >= png.width || y >= png.height) continue;
    const i = (png.width * y + x) << 2;
    r += png.data[i];
    g += png.data[i + 1];
    b += png.data[i + 2];
    n += 1;
  }
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
}

/**
 * Recorta a logo e remove fundo preto/uniforme para impressao em papel branco.
 */
export function preparePrintLogoPng(src?: string): Buffer | null {
  const input = loadLogoBuffer(src);
  if (!input) return null;
  try {
    const png = PNG.sync.read(input);
    const bg = sampleBackground(png);
    const bgLuma = 0.299 * bg.r + 0.587 * bg.g + 0.114 * bg.b;
    const keyDark = bgLuma < 40;
    const threshold = keyDark ? 48 : 28;

    let minX = png.width;
    let minY = png.height;
    let maxX = 0;
    let maxY = 0;
    let kept = 0;

    for (let y = 0; y < png.height; y += 1) {
      for (let x = 0; x < png.width; x += 1) {
        const i = (png.width * y + x) << 2;
        const r = png.data[i];
        const g = png.data[i + 1];
        const b = png.data[i + 2];
        const a = png.data[i + 3];
        const isBg = a < 16 || colorDist(r, g, b, bg.r, bg.g, bg.b) <= threshold;
        if (isBg) {
          png.data[i + 3] = 0;
          continue;
        }
        kept += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }

    if (!kept || maxX < minX) return PNG.sync.write(png);

    const pad = 6;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(png.width - 1, maxX + pad);
    maxY = Math.min(png.height - 1, maxY + pad);
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    const cropped = new PNG({ width: w, height: h });
    PNG.bitblt(png, cropped, minX, minY, w, h, 0, 0);
    return PNG.sync.write(cropped);
  } catch {
    return null;
  }
}

export function preparePrintLogoDataUrl(src?: string): string {
  const processed = preparePrintLogoPng(src);
  if (processed) {
    return `data:image/png;base64,${processed.toString('base64')}`;
  }
  return '';
}
