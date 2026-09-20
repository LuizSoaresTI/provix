import { execFile } from 'child_process';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';
import { PNG } from 'pngjs';

const execFileAsync = promisify(execFile);
const jsQR: (
  data: Uint8ClampedArray,
  width: number,
  height: number,
) => { data: string } | null = require('jsqr');

function pdfBytesFromSource(source: Buffer | string): Buffer | null {
  if (Buffer.isBuffer(source)) {
    return source.subarray(0, 4).toString('utf8') === '%PDF' ? source : null;
  }
  const raw = String(source || '').trim();
  if (!raw) return null;
  if (raw.startsWith('data:')) {
    const comma = raw.indexOf(',');
    const buf = Buffer.from(comma >= 0 ? raw.slice(comma + 1) : raw, 'base64');
    return buf.subarray(0, 4).toString('utf8') === '%PDF' ? buf : null;
  }
  if (/^JVBERi0/.test(raw)) {
    const buf = Buffer.from(raw, 'base64');
    return buf.subarray(0, 4).toString('utf8') === '%PDF' ? buf : null;
  }
  return null;
}

export async function extractPixEmvFromPdf(source: Buffer | string): Promise<string | null> {
  const pdf = pdfBytesFromSource(source);
  if (!pdf) return null;

  const dir = await mkdtemp(join(tmpdir(), 'provix-pix-'));
  try {
    const pdfPath = join(dir, 'boleto.pdf');
    await writeFile(pdfPath, pdf);
    await execFileAsync(
      'pdftoppm',
      ['-png', '-r', '140', '-f', '1', '-l', '1', '-singlefile', pdfPath, join(dir, 'page')],
      { timeout: 15000 },
    );
    const png = PNG.sync.read(await readFile(join(dir, 'page.png')));
    const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    const emv = String(code?.data || '').trim();
    return emv.startsWith('000201') ? emv : null;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
