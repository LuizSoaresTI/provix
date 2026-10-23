import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import { DataSource } from 'typeorm';

const execFileAsync = promisify(execFile);

export interface ProviderSchemaResult {
  migrationsApplied: string[];
  migrationsSkipped: string[];
  migrationsFailed: Array<{ version: string; error: string }>;
}

@Injectable()
export class SchemaService {
  private readonly logger = new Logger(SchemaService.name);

  constructor(@InjectDataSource() private dataSource: DataSource) {}

  /**
   * O usuario da aplicacao nao tem DDL. A criacao de schema usa
   * DB_PROVISION_USER / DB_PROVISION_PASS so neste processo filho.
   * Sem essas variaveis, permanece o DB_USER atual (desenvolvimento).
   */
  private provisionDbEnv(): Record<string, string> {
    const user = process.env.DB_PROVISION_USER?.trim();
    const pass = process.env.DB_PROVISION_PASS;
    if (!user || pass == null || pass === '') return {};
    return { DB_USER: user, DB_PASS: pass };
  }

  private async grantAppSchema(slug: string): Promise<void> {
    if (!this.provisionDbEnv().DB_USER) return;
    this.logger.log(
      `Concedendo acesso da aplicacao ao schema provix_isp_${slug}`,
    );
    await this.runMigrationScript(
      'scripts/migrations/lib/grant-app-access.js',
      slug,
    );
  }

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
        ...this.provisionDbEnv(),
        ...extraEnv,
      },
    });
  }

  /**
   * Aplica todas as migrations liberadas (v001 + v002..vN) para um novo provedor.
   */
  async createProviderSchema(
    slug: string,
    adminPassword: string,
  ): Promise<ProviderSchemaResult> {
    const result: ProviderSchemaResult = {
      migrationsApplied: [],
      migrationsSkipped: [],
      migrationsFailed: [],
    };

    try {
      if (this.provisionDbEnv().DB_USER) {
        this.logger.log(
          `Criando schema provix_isp_${slug} com usuario de provisionamento`,
        );
      }
      await this.runMigrationScript('scripts/migrations/v001_schema_base.js', slug, {
        PROVIX_ADMIN_PASSWORD: adminPassword,
      });
      result.migrationsApplied.push('v001');

      const released: Array<{ version: string; script_path: string }> =
        await this.dataSource.query(`
        SELECT version, script_path FROM provix_core.schema_migration_versions
        WHERE status = 'released' AND version != 'v001'
        ORDER BY version ASC
      `);

      const appliedRows: Array<{ version: string }> = await this.dataSource.query(
        `
        SELECT version FROM provix_core.schema_migrations
        WHERE slug = ? AND status = 'success'
      `,
        [slug],
      );
      const appliedSet = new Set(appliedRows.map((r) => r.version));

      for (const row of released) {
        if (appliedSet.has(row.version)) {
          this.logger.log(`SKIP: ${row.version} ja aplicada em ${slug}`);
          result.migrationsSkipped.push(row.version);
          continue;
        }

        try {
          this.logger.log(`Aplicando ${row.version} em ${slug}...`);
          await this.runMigrationScript(row.script_path, slug);
          result.migrationsApplied.push(row.version);
          appliedSet.add(row.version);
        } catch (err: any) {
          const msg = [err.stderr, err.stdout, err.message]
            .filter(Boolean)
            .map((s) => String(s).trim())
            .join('\n');
          result.migrationsFailed.push({
            version: row.version,
            error: msg || 'falha desconhecida',
          });
          this.logger.error(`ERRO: ${row.version} em ${slug} — ${msg}`);
        }
      }

      if (result.migrationsFailed.length > 0) {
        const summary = result.migrationsFailed
          .map((f) => `${f.version}: ${f.error}`)
          .join('; ');
        throw new InternalServerErrorException(
          `Schema provix_isp_${slug} criado parcialmente. Falhas: ${summary}`,
        );
      }

      await this.grantAppSchema(slug);
      return result;
    } catch (error: any) {
      if (error instanceof InternalServerErrorException) {
        throw error;
      }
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
