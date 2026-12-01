import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { BoletoStorageWriter } from './boleto-storage-writer';
import { BoletoUrlArchiver } from './boleto-url-archive';
import { InvoiceColumnCache } from './invoice-column-cache';
import { StorageService } from './storage.service';
import { validarSlug } from './storage-key';

const JANELA_HORAS = 48;

export function sqlCandidatas(schema: string): string {
  return `SELECT \`id\`, \`storage_key\`, \`created_at\` FROM \`${schema}\`.\`invoices\` WHERE \`id\` > ?`;
}

export function filtrarCandidatas(
  linhas: Array<{ id: number; storage_key?: string | null; created_at?: string | Date | null }>,
  agora = new Date(),
  horas = JANELA_HORAS,
): number[] {
  const limite = agora.getTime() - horas * 60 * 60 * 1000;
  return linhas
    .filter((linha) => {
      if (linha.storage_key) return false;
      const criado = linha.created_at ? new Date(linha.created_at).getTime() : NaN;
      return Number.isFinite(criado) && criado >= limite;
    })
    .map((linha) => Number(linha.id))
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((a, b) => a - b);
}

@Injectable()
export class BoletoStorageResendService {
  private readonly logger = new Logger(BoletoStorageResendService.name);
  /** Trava neste processo. Uma trava distribuida pode substituir reservar(). */
  private emExecucao = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly storage: StorageService,
    private readonly colunas: InvoiceColumnCache,
    private readonly writer: BoletoStorageWriter,
    @Optional() private readonly archiver?: BoletoUrlArchiver,
  ) {}

  @Cron('*/15 * * * *')
  async agendado(): Promise<void> {
    await this.executar();
  }

  async executar(): Promise<{ enviados: number; falhas: number }> {
    if (!(await this.reservar())) return { enviados: 0, falhas: 0 };
    try {
      return await this.varrer();
    } catch (err) {
      this.logger.warn(`boleto_pdf_reenvio falhou ${err instanceof Error ? err.name : 'erro'}`);
      return { enviados: 0, falhas: 1 };
    } finally {
      this.emExecucao = false;
    }
  }

  private async reservar(): Promise<boolean> {
    if (this.emExecucao) return false;
    this.emExecucao = true;
    return true;
  }

  private async varrer(): Promise<{ enviados: number; falhas: number }> {
    const lote = this.inteiro('STORAGE_RESEND_BATCH', 20);
    const faixa = this.inteiro('STORAGE_RESEND_LOOKBACK', 2000);
    const slugs = await this.slugsHabilitados();
    let enviados = 0;
    let falhas = 0;
    for (const slug of slugs) {
      const resultado = await this.provedor(slug, faixa, lote);
      enviados += resultado.enviados;
      falhas += resultado.falhas;
    }
    if (slugs.length) {
      this.logger.log(`boleto_pdf_reenvio enviados=${enviados} falhas=${falhas}`);
    }
    return { enviados, falhas };
  }

  private async provedor(slug: string, faixa: number, lote: number): Promise<{ enviados: number; falhas: number }> {
    const schema = this.colunas.schemaDe(slug);
    if (!schema || !(await this.colunas.temStorage(schema))) return { enviados: 0, falhas: 0 };
    const [topo] = await this.dataSource.query(
      `SELECT MAX(\`id\`) AS max_id FROM \`${schema}\`.\`invoices\``,
    );
    const maxId = Number(topo?.max_id || 0);
    if (!maxId) return { enviados: 0, falhas: 0 };
    const linhas = await this.dataSource.query(sqlCandidatas(schema), [Math.max(0, maxId - faixa)]);
    const ids = filtrarCandidatas(linhas).slice(0, lote);
    let enviados = 0;
    let falhas = 0;
    for (const id of ids) {
      try {
        const [linha] = await this.dataSource.query(
          `SELECT \`boleto_pdf\` FROM \`${schema}\`.\`invoices\` WHERE \`id\` = ? LIMIT 1`,
          [id],
        );
        const pdf = linha?.boleto_pdf;
        const texto = Buffer.isBuffer(pdf) ? pdf.toString('utf8') : String(pdf || '');
        if (/^https?:\/\//i.test(texto.trim()) && this.archiver) {
          const antes = await this.chave(schema, id);
          const ok = await this.archiver.guardar(slug, id, texto);
          const depois = await this.chave(schema, id);
          if (ok && depois && depois !== antes) enviados += 1;
          continue;
        }
        if (!texto.trim().startsWith('data:')) continue;
        const antes = await this.chave(schema, id);
        await this.writer.gravarDataUri(slug, id, texto);
        const depois = await this.chave(schema, id);
        if (depois && depois !== antes) enviados += 1;
        else falhas += 1;
      } catch (err) {
        falhas += 1;
        this.logger.warn(`boleto_pdf_reenvio invoice=${id} provider=${slug} ${err instanceof Error ? err.name : 'erro'}`);
      }
    }
    return { enviados, falhas };
  }

  private async chave(schema: string, id: number): Promise<string | null> {
    const [linha] = await this.dataSource.query(
      `SELECT \`storage_key\` FROM \`${schema}\`.\`invoices\` WHERE \`id\` = ? LIMIT 1`,
      [id],
    );
    const valor = linha?.storage_key;
    return valor ? String(valor) : null;
  }

  private async slugsHabilitados(): Promise<string[]> {
    let linhas: Array<{ slug: string }> = [];
    try {
      linhas = await this.dataSource.query(
        `SELECT \`slug\` FROM \`provix_core\`.\`providers\` WHERE \`status\` IN ('active', 'trial') ORDER BY \`slug\``,
      );
    } catch (err) {
      this.logger.warn(`boleto_pdf_reenvio provedores ${err instanceof Error ? err.name : 'erro'}`);
      return [];
    }
    return linhas
      .map((linha) => String(linha.slug || ''))
      .filter((slug) => validarSlug(slug) && this.storage.isEnabledFor(slug));
  }

  private inteiro(nome: string, padrao: number): number {
    const valor = Number(this.config.get<string>(nome) || padrao);
    if (!Number.isInteger(valor) || valor < 1) return padrao;
    return valor;
  }
}
