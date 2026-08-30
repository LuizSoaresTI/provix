import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';

@Injectable()
export class MigrationsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private backendRoot() {
    return process.cwd();
  }

  private resolveScript(scriptPath: string) {
    const full = path.join(this.backendRoot(), scriptPath);
    if (!fs.existsSync(full)) {
      throw new BadRequestException(`Script de migration nao encontrado: ${scriptPath}`);
    }
    return full;
  }

  async getVersions() {
    return this.dataSource.query(`
      SELECT
        v.version,
        v.description,
        v.script_path,
        v.status,
        v.tested_at,
        v.released_at,
        v.released_by,
        v.created_at,
        COUNT(CASE WHEN sm.status = 'success' THEN 1 END) AS providers_updated,
        COUNT(CASE WHEN sm.status = 'error' THEN 1 END) AS providers_error,
        (SELECT COUNT(*) FROM provix_core.providers WHERE status IN ('active','trial')) AS total_providers
      FROM provix_core.schema_migration_versions v
      LEFT JOIN provix_core.schema_migrations sm ON sm.version COLLATE utf8mb4_unicode_ci = v.version
      GROUP BY v.version, v.description, v.script_path, v.status, v.tested_at, v.released_at, v.released_by, v.created_at
      ORDER BY v.version DESC
    `);
  }

  async getProviderMigrationStatus(version: string) {
    return this.dataSource.query(
      `
      SELECT
        p.slug,
        p.company_name,
        p.status AS provider_status,
        sm.status,
        sm.applied_at,
        sm.error_msg
      FROM provix_core.providers p
      LEFT JOIN provix_core.schema_migrations sm
        ON sm.slug COLLATE utf8mb4_unicode_ci = p.slug AND sm.version = ?
      WHERE p.status IN ('active','trial')
      ORDER BY p.company_name
    `,
      [version],
    );
  }

  async releaseVersion(version: string, releasedBy: string) {
    const [successfulMigration] = await this.dataSource.query(
      `
      SELECT id FROM provix_core.schema_migrations
      WHERE version = ? AND status = 'success'
      LIMIT 1
    `,
      [version],
    );

    if (!successfulMigration) {
      throw new BadRequestException(
        'Versao nao pode ser liberada — ainda nao foi testada com sucesso em nenhum provedor',
      );
    }

    const [bflinkSuccess] = await this.dataSource.query(
      `
      SELECT id FROM provix_core.schema_migrations
      WHERE version = ? AND slug = 'bflink' AND status = 'success'
      LIMIT 1
    `,
      [version],
    );

    if (!bflinkSuccess) {
      throw new BadRequestException(
        `Não é possível liberar a versão ${version}: o schema bflink (homologação) ainda não tem aplicação com sucesso registrada. Teste primeiro no bflink.`,
      );
    }

    await this.dataSource.query(
      `
      UPDATE provix_core.schema_migration_versions SET
        status = 'released',
        tested_at = COALESCE(tested_at, NOW()),
        released_at = NOW(),
        released_by = ?
      WHERE version = ?
    `,
      [releasedBy, version],
    );

    return { message: `Versao ${version} liberada para producao por ${releasedBy}` };
  }

  async applyVersionToAll(version: string) {
    const [ver] = await this.dataSource.query(
      `SELECT status, script_path FROM provix_core.schema_migration_versions WHERE version = ? LIMIT 1`,
      [version],
    );

    if (!ver) throw new BadRequestException('Versao nao encontrada');
    if (ver.status !== 'released') {
      throw new BadRequestException('Versao nao esta liberada para producao');
    }

    const scriptFile = this.resolveScript(ver.script_path);

    const pending = await this.dataSource.query(
      `
      SELECT p.slug FROM provix_core.providers p
      WHERE p.status IN ('active','trial')
        AND NOT EXISTS (
          SELECT 1 FROM provix_core.schema_migrations sm
          WHERE sm.slug COLLATE utf8mb4_unicode_ci = p.slug AND sm.version = ? AND sm.status = 'success'
        )
    `,
      [version],
    );

    const results: { slug: string; status: string; error?: string }[] = [];

    for (const provider of pending) {
      try {
        execSync(`node "${scriptFile}" --slug=${provider.slug}`, {
          stdio: 'pipe',
          cwd: this.backendRoot(),
        });
        results.push({ slug: provider.slug, status: 'success' });
      } catch (err: any) {
        const msg = err.stderr?.toString() || err.message || 'Erro desconhecido';
        results.push({ slug: provider.slug, status: 'error', error: msg });
      }
    }

    return {
      version,
      total: pending.length,
      results,
      success: results.filter((r) => r.status === 'success').length,
      errors: results.filter((r) => r.status === 'error').length,
    };
  }
}
