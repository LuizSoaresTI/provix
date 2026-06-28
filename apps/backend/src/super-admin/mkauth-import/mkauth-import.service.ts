import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { CommitMkauthImportDto } from './dto/commit-mkauth-import.dto';

const execFileAsync = promisify(execFile);

const IMPORT_BASE = process.env.MKAUTH_IMPORT_DIR || '/tmp/mkauth-import';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

type MkauthImportScripts = {
  runPreview: (opts: { dir: string; slug?: string }) => Promise<Record<string, unknown>>;
  runCommit: (opts: {
    dir: string;
    slug: string;
    previewData?: Record<string, unknown>;
    approvedPlans?: string[];
    force?: boolean;
  }) => Promise<Record<string, unknown>>;
  savePreviewToFile: (importDir: string, slug: string, preview: Record<string, unknown>) => string;
  loadPreviewFromFile: (importDir: string, slug: string) => Record<string, unknown>;
  sanitizePreviewForApi: (preview: Record<string, unknown>) => Record<string, unknown>;
  resolveSqlRoot: (baseDir: string) => string;
};

@Injectable()
export class MkauthImportService {
  private scripts: MkauthImportScripts;

  constructor() {
    const scriptsDir = path.join(process.cwd(), 'scripts', 'mkauth-import');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const importService = require(path.join(scriptsDir, 'import-service.js'));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const parser = require(path.join(scriptsDir, 'parser.js'));
    this.scripts = {
      ...importService,
      resolveSqlRoot: parser.resolveSqlRoot,
    };
  }

  cleanupOldImports() {
    if (!fs.existsSync(IMPORT_BASE)) return;
    for (const name of fs.readdirSync(IMPORT_BASE)) {
      const full = path.join(IMPORT_BASE, name);
      try {
        const stat = fs.statSync(full);
        if (Date.now() - stat.mtimeMs > MAX_AGE_MS) {
          fs.rmSync(full, { recursive: true, force: true });
        }
      } catch {
        /* ignore */
      }
    }
  }

  private importDir(importId: string) {
    return path.join(IMPORT_BASE, importId);
  }

  assertImportExists(importId: string) {
    const dir = this.importDir(importId);
    if (!fs.existsSync(dir)) {
      throw new NotFoundException(`Importacao "${importId}" nao encontrada ou expirada`);
    }
    return dir;
  }

  async uploadMaz(file: Express.Multer.File) {
    this.cleanupOldImports();

    if (!file?.buffer?.length) {
      throw new BadRequestException('Arquivo .maz obrigatorio');
    }

    const original = (file.originalname || '').toLowerCase();
    if (!original.endsWith('.maz')) {
      throw new BadRequestException('Envie um arquivo com extensao .maz');
    }

    const importId = randomUUID();
    const dir = this.importDir(importId);
    const sqlDir = path.join(dir, 'sql');
    fs.mkdirSync(sqlDir, { recursive: true });

    const mazPath = path.join(dir, 'upload.maz');
    fs.writeFileSync(mazPath, file.buffer);

    try {
      await execFileAsync('bash', [
        '-c',
        `bunzip2 -dc ${JSON.stringify(mazPath)} | tar -xf - -C ${JSON.stringify(sqlDir)}`,
      ]);
    } catch (err: unknown) {
      fs.rmSync(dir, { recursive: true, force: true });
      const msg = err instanceof Error ? err.message : String(err);
      throw new BadRequestException(`Falha ao extrair .maz: ${msg}`);
    }

    const sqlRoot = this.scripts.resolveSqlRoot(dir);
    const sqlFiles = fs.existsSync(sqlRoot)
      ? fs.readdirSync(sqlRoot).filter((f) => f.toLowerCase().endsWith('.sql'))
      : [];

    if (!sqlFiles.length) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw new BadRequestException('Nenhum arquivo .sql encontrado dentro do .maz');
    }

    return {
      importId,
      sqlRoot,
      sqlFilesCount: sqlFiles.length,
      sqlFiles: sqlFiles.slice(0, 20),
    };
  }

  async preview(importId: string, slug: string) {
    const dir = this.assertImportExists(importId);
    const sqlRoot = this.scripts.resolveSqlRoot(dir);
    const preview = await this.scripts.runPreview({ dir: sqlRoot, slug });
    preview.import_id = importId;
    this.scripts.savePreviewToFile(dir, slug, preview);
    return this.scripts.sanitizePreviewForApi(preview);
  }

  async commit(importId: string, dto: CommitMkauthImportDto) {
    const dir = this.assertImportExists(importId);
    const sqlRoot = this.scripts.resolveSqlRoot(dir);
    const previewData = this.scripts.loadPreviewFromFile(dir, dto.slug);

    const result = await this.scripts.runCommit({
      dir: sqlRoot,
      slug: dto.slug,
      previewData,
      approvedPlans: dto.aprovarPlanos || [],
      force: Boolean(dto.forcar),
    });

    return result;
  }
}
