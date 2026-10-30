import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validarSlug } from './storage-key';

const CACHE_TTL_MS = 10 * 60 * 1000;

export const STORAGE_INVOICE_COLUMNS = [
  'storage_key',
  'storage_sha256',
  'storage_size_bytes',
  'storage_content_type',
  'storage_uploaded_at',
] as const;

@Injectable()
export class InvoiceColumnCache {
  private readonly logger = new Logger(InvoiceColumnCache.name);
  private readonly cache = new Map<string, { names: Set<string>; expiresAt: number }>();

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  schemaDe(slug: string): string | null {
    if (!validarSlug(slug)) return null;
    return `provix_isp_${slug}`;
  }

  async nomes(schema: string): Promise<Set<string> | null> {
    const cached = this.cache.get(schema);
    if (cached && cached.expiresAt > Date.now()) return cached.names;
    try {
      const rows: Array<{ column_name?: string; COLUMN_NAME?: string }> = await this.dataSource.query(
        `SELECT \`COLUMN_NAME\` AS column_name
         FROM \`information_schema\`.\`COLUMNS\`
         WHERE \`TABLE_SCHEMA\` = ? AND \`TABLE_NAME\` = ?`,
        [schema, 'invoices'],
      );
      const names = new Set(
        rows
          .map((row) => String(row.column_name || row.COLUMN_NAME || ''))
          .filter((name) => name.length > 0),
      );
      if (!names.size) {
        this.logger.error(`information_schema nao retornou colunas de invoices no schema ${schema}`);
        return null;
      }
      this.cache.set(schema, { names, expiresAt: Date.now() + CACHE_TTL_MS });
      return names;
    } catch (err) {
      this.logger.error(
        `Falha ao consultar colunas de invoices no schema ${schema}`,
        err instanceof Error ? err.stack : undefined,
      );
      return null;
    }
  }

  async temStorage(schema: string): Promise<boolean> {
    const nomes = await this.nomes(schema);
    if (!nomes) return false;
    return STORAGE_INVOICE_COLUMNS.every((coluna) => nomes.has(coluna));
  }
}
