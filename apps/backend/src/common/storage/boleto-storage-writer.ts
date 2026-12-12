import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { lerBoletoPdf } from './boleto-pdf';
import { InvoiceColumnCache } from './invoice-column-cache';
import { StorageService } from './storage.service';

@Injectable()
export class BoletoStorageWriter {
  private readonly logger = new Logger(BoletoStorageWriter.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly colunas: InvoiceColumnCache,
  ) {}

  /** Nunca lanca. Falha no Garage nao interrompe a emissao. */
  async gravarDataUri(slug: string, invoiceId: number | string, valor: string | null | undefined): Promise<void> {
    try {
      const texto = String(valor || '').trim();
      if (!texto.startsWith('data:')) return;
      if (!this.storage.isEnabledFor(slug)) return;
      const schema = this.colunas.schemaDe(slug);
      const id = Number(invoiceId);
      if (!schema || !Number.isInteger(id) || id < 1) return;
      if (!(await this.colunas.temStorage(schema))) {
        this.logger.warn(`storage colunas ausentes schema=${schema} invoice=${id}`);
        return;
      }
      const lido = lerBoletoPdf(texto);
      if (lido.origem !== 'arquivo') return;
      await this.salvar(slug, id, schema, lido.buffer, lido.contentType);
    } catch (err) {
      this.logger.warn(
        `storage upload invoice=${invoiceId} provider=${slug} ${err instanceof Error ? err.name : 'erro'}`,
      );
    }
  }

  /** True quando a fatura ja tem arquivo no Garage. */
  async jaGuardado(slug: string, invoiceId: number | string): Promise<boolean> {
    try {
      if (!this.storage.isEnabledFor(slug)) return false;
      const schema = this.colunas.schemaDe(slug);
      const id = Number(invoiceId);
      if (!schema || !Number.isInteger(id) || id < 1) return false;
      if (!(await this.colunas.temStorage(schema))) return false;
      const [linha] = await this.dataSource.query(
        `SELECT \`storage_key\` FROM \`${schema}\`.\`invoices\` WHERE \`id\` = ? LIMIT 1`,
        [id],
      );
      return Boolean(linha?.storage_key);
    } catch {
      return false;
    }
  }

  /**
   * Guarda o PDF baixado de uma URL. Nao substitui uma copia que ja existe.
   * Nunca lanca.
   */
  async gravarArquivo(slug: string, invoiceId: number | string, buffer: Buffer): Promise<boolean> {
    try {
      if (!this.storage.isEnabledFor(slug)) return false;
      if (!Buffer.isBuffer(buffer) || buffer.length < 5 || buffer.subarray(0, 4).toString('utf8') !== '%PDF') {
        return false;
      }
      const schema = this.colunas.schemaDe(slug);
      const id = Number(invoiceId);
      if (!schema || !Number.isInteger(id) || id < 1) return false;
      if (!(await this.colunas.temStorage(schema))) return false;
      const [linha] = await this.dataSource.query(
        `SELECT \`storage_key\` FROM \`${schema}\`.\`invoices\` WHERE \`id\` = ? LIMIT 1`,
        [id],
      );
      if (linha?.storage_key) return true;
      return await this.salvar(slug, id, schema, buffer, 'application/pdf');
    } catch (err) {
      this.logger.warn(
        `storage upload invoice=${invoiceId} provider=${slug} ${err instanceof Error ? err.name : 'erro'}`,
      );
      return false;
    }
  }

  private async salvar(
    slug: string,
    id: number,
    schema: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<boolean> {
    const [linha] = await this.dataSource.query(
      `SELECT \`created_at\` FROM \`${schema}\`.\`invoices\` WHERE \`id\` = ? LIMIT 1`,
      [id],
    );
    const data = linha?.created_at ? new Date(linha.created_at) : new Date();
    const ext = contentType.includes('png') ? 'png' : 'pdf';
    const key = this.storage.buildKey(slug, 'boletos', id, data, ext);
    const gravado = await this.storage.put(key, buffer, contentType);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`invoices\` SET
         \`storage_key\` = ?,
         \`storage_sha256\` = ?,
         \`storage_size_bytes\` = ?,
         \`storage_content_type\` = ?,
         \`storage_uploaded_at\` = NOW(),
         \`boleto_pdf\` = IF(\`boleto_pdf\` LIKE 'data:%', NULL, \`boleto_pdf\`)
       WHERE \`id\` = ?`,
      [gravado.key, gravado.sha256, gravado.sizeBytes, contentType.slice(0, 100), id],
    );
    return true;
  }
}
