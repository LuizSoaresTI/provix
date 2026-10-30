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
      const [linha] = await this.dataSource.query(
        `SELECT \`created_at\` FROM \`${schema}\`.\`invoices\` WHERE \`id\` = ? LIMIT 1`,
        [id],
      );
      const data = linha?.created_at ? new Date(linha.created_at) : new Date();
      const ext = lido.contentType.includes('png') ? 'png' : 'pdf';
      const key = this.storage.buildKey(slug, 'boletos', id, data, ext);
      const gravado = await this.storage.put(key, lido.buffer, lido.contentType);
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`invoices\` SET
           \`storage_key\` = ?,
           \`storage_sha256\` = ?,
           \`storage_size_bytes\` = ?,
           \`storage_content_type\` = ?,
           \`storage_uploaded_at\` = NOW()
         WHERE \`id\` = ?`,
        [gravado.key, gravado.sha256, gravado.sizeBytes, lido.contentType.slice(0, 100), id],
      );
    } catch (err) {
      this.logger.warn(
        `storage upload invoice=${invoiceId} provider=${slug} ${err instanceof Error ? err.name : 'erro'}`,
      );
    }
  }
}
