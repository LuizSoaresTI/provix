import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import { DataSource } from 'typeorm';

const execFileAsync = promisify(execFile);

@Injectable()
export class SchemaService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private async runMigrationScript(
    scriptRelativePath: string,
    slug: string,
    extraEnv?: Record<string, string>,
  ): Promise<void> {
    const scriptPath = path.join(process.cwd(), scriptRelativePath);
    await execFileAsync(process.execPath, [scriptPath, `--slug=${slug}`], {
      cwd: process.cwd(),
      timeout: 180000,
      env: {
        ...process.env,
        ...extraEnv,
      },
    });
  }

  async createProviderSchema(slug: string, adminPassword: string): Promise<void> {
    try {
      await this.runMigrationScript('scripts/migrations/v001_schema_base.js', slug, {
        PROVIX_ADMIN_PASSWORD: adminPassword,
      });

      const released: Array<{ script_path: string }> = await this.dataSource.query(`
        SELECT script_path FROM provix_core.schema_migration_versions
        WHERE status = 'released' AND version != 'v001'
        ORDER BY version ASC
      `);

      for (const row of released) {
        await this.runMigrationScript(row.script_path, slug);
      }
    } catch (error: any) {
      const detail = [error.stderr, error.stdout, error.message]
        .filter(Boolean)
        .map((s) => String(s).trim())
        .join('\n');
      throw new InternalServerErrorException(
        `Erro ao criar schema provix_isp_${slug}: ${detail || 'falha desconhecida'}`,
      );
    }
  }
}
