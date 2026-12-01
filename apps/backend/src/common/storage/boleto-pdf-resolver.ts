import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { lerBoletoPdf } from './boleto-pdf';
import { BoletoUrlArchiver } from './boleto-url-archive';
import { InvoiceColumnCache } from './invoice-column-cache';
import { StorageService } from './storage.service';

export type FonteLeitura = 'garage' | 'banco' | 'falha';

function comoTexto(valor: unknown): string | null {
  if (valor == null) return null;
  const texto = Buffer.isBuffer(valor) ? valor.toString('utf8') : String(valor);
  return texto.trim() ? texto : null;
}

function mesmoBytes(atual: string | null, buffer: Buffer): boolean {
  if (!atual || !atual.trim().startsWith('data:')) return false;
  try {
    const lido = lerBoletoPdf(atual.trim());
    return lido.origem === 'arquivo' && lido.buffer.equals(buffer);
  } catch {
    return false;
  }
}

@Injectable()
export class BoletoPdfResolver {
  private readonly logger = new Logger(BoletoPdfResolver.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly colunas: InvoiceColumnCache,
    @Optional() private readonly archiver?: BoletoUrlArchiver,
  ) {}

  /** Baixa a URL oficial uma vez e guarda no Garage. A leitura segue em origem(). */
  async prepararCopia(slug: string, invoiceId: number | string, atual?: string | null): Promise<void> {
    if (!this.archiver) return;
    const texto = String(atual || '').trim();
    if (!/^https?:\/\//i.test(texto)) return;
    await this.archiver.guardar(slug, invoiceId, texto);
  }

  /**
   * Devolve o PDF no mesmo formato ja gravado (data URI ou URL).
   * Se os bytes do Garage forem os mesmos da coluna, devolve o texto original.
   */
  async origem(slug: string, invoiceId: number | string, atual?: string | null): Promise<string | null> {
    const id = Number(invoiceId);
    const coluna = comoTexto(atual);
    if (!Number.isInteger(id) || id < 1) return coluna;
    const schema = this.colunas.schemaDe(slug);
    if (!schema) return coluna;

    let chave: string | null = null;
    let contentType = 'application/pdf';
    if (this.storage.isEnabledFor(slug) && (await this.colunas.temStorage(schema))) {
      try {
        const [linha] = await this.dataSource.query(
          `SELECT \`storage_key\`, \`storage_content_type\`
           FROM \`${schema}\`.\`invoices\` WHERE \`id\` = ? LIMIT 1`,
          [id],
        );
        chave = comoTexto(linha?.storage_key);
        if (linha?.storage_content_type) contentType = String(linha.storage_content_type);
      } catch (err) {
        this.logger.warn(`storage leitura meta invoice=${id} provider=${slug} ${err instanceof Error ? err.name : 'erro'}`);
      }
    }

    if (chave) {
      try {
        const buffer = await this.storage.get(chave);
        this.registrar(slug, id, 'garage');
        if (mesmoBytes(coluna, buffer)) return coluna;
        return `data:${contentType};base64,${buffer.toString('base64')}`;
      } catch (err) {
        this.logger.warn(
          `storage leitura invoice=${id} provider=${slug} fallback=banco ${err instanceof Error ? err.name : 'erro'}`,
        );
      }
    }

    const valor = coluna != null ? coluna : await this.lerColuna(schema, id);
    if (valor) {
      this.registrar(slug, id, 'banco');
      return valor;
    }
    if (chave) this.registrar(slug, id, 'falha');
    return null;
  }

  private async lerColuna(schema: string, id: number): Promise<string | null> {
    try {
      const [linha] = await this.dataSource.query(
        `SELECT \`boleto_pdf\` FROM \`${schema}\`.\`invoices\` WHERE \`id\` = ? LIMIT 1`,
        [id],
      );
      return comoTexto(linha?.boleto_pdf);
    } catch (err) {
      this.logger.warn(`boleto_pdf leitura invoice=${id} ${err instanceof Error ? err.name : 'erro'}`);
      return null;
    }
  }

  private registrar(slug: string, invoiceId: number, fonte: FonteLeitura): void {
    this.logger.log(`boleto_pdf_leitura provider=${slug} invoice=${invoiceId} fonte=${fonte}`);
  }
}
