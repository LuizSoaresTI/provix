import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isValidProviderSlugFormat } from '../../common/provider-slug';
import { SicrediSettlementService } from '../gateways/sicredi/sicredi-settlement.service';
import { SicrediService } from '../gateways/sicredi/sicredi.service';
import { SicrediApiError } from '../gateways/sicredi/sicredi.types';
import { billingTodayString } from '../invoices/invoice-late-charges.util';

const LOTE_IN = 500;

interface Contadores {
  webhooks_reprocessados: number;
  webhooks_ok: number;
  webhooks_erro: number;
  liquidados_api: number;
  baixadas: number;
  ja_pagas: number;
  alertas: number;
  sem_fatura: number;
  erros: number;
}

export interface ContaConciliada extends Contadores {
  slug: string;
  accountId: number;
  linha: string;
}

export interface ExecucaoConciliacao {
  pulada: boolean;
  contas: ContaConciliada[];
}

@Injectable()
export class SicrediReconciliationService implements OnModuleInit {
  private readonly logger = new Logger(SicrediReconciliationService.name);
  private runningFrequente = false;
  private runningDiaria = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly sicrediService: SicrediService,
    private readonly settlement: SicrediSettlementService,
  ) {}

  onModuleInit() {
    setTimeout(() => {
      void this.executarFrequente('startup');
    }, 30000);
  }

  @Cron('7-59/15 * * * *')
  async runFrequente(): Promise<void> {
    await this.executarFrequente('cron');
  }

  @Cron('20 5 * * *')
  async runDiaria(): Promise<void> {
    await this.executarDiaria('cron');
  }

  async executarFrequente(trigger = 'manual'): Promise<ExecucaoConciliacao> {
    return this.executar('frequente', this.runningFrequente, (valor) => {
      this.runningFrequente = valor;
    }, trigger, true, [0, -1]);
  }

  async executarDiaria(trigger = 'manual'): Promise<ExecucaoConciliacao> {
    return this.executar('diaria', this.runningDiaria, (valor) => {
      this.runningDiaria = valor;
    }, trigger, false, [-1, -2, -3, -4, -5]);
  }

  private async executar(
    tipo: 'frequente' | 'diaria',
    ocupada: boolean,
    marcar: (valor: boolean) => void,
    trigger: string,
    reprocessarWebhooks: boolean,
    offsets: number[],
  ): Promise<ExecucaoConciliacao> {
    if (ocupada) {
      this.logger.warn(`Conciliacao Sicredi ${tipo} ja em andamento — pulando`);
      return { pulada: true, contas: [] };
    }
    marcar(true);
    const contas: ContaConciliada[] = [];
    try {
      this.logger.log(`Conciliacao Sicredi ${tipo} iniciada (${trigger})`);
      const providers = await this.dataSource.query(
        `SELECT slug FROM provix_core.providers WHERE status IN ('active','trial')`,
      );
      for (const provider of providers) {
        const slug = String(provider.slug);
        if (!isValidProviderSlugFormat(slug)) continue;
        try {
          const daConta = await this.conciliarProvedor(slug, tipo, reprocessarWebhooks, offsets);
          contas.push(...daConta);
        } catch (err) {
          this.logger.error(`Sicredi conciliacao falha no provedor slug=${slug} ${this.nome(err)}`);
        }
      }
      this.logger.log(`Conciliacao Sicredi ${tipo} concluida (${trigger}) contas=${contas.length}`);
      return { pulada: false, contas };
    } finally {
      marcar(false);
    }
  }

  private async conciliarProvedor(
    slug: string,
    tipo: 'frequente' | 'diaria',
    reprocessarWebhooks: boolean,
    offsets: number[],
  ): Promise<ContaConciliada[]> {
    const contas = await this.listarContas(slug);
    if (!contas.length) return [];
    const mapa = new Map<number, Contadores>();
    for (const conta of contas) mapa.set(Number(conta.id), this.zerar());
    const credencial = new Set<number>();
    if (reprocessarWebhooks) {
      await this.reprocessarWebhooks(slug, [...mapa.keys()], mapa, credencial);
    }
    for (const conta of contas) {
      const accountId = Number(conta.id);
      const stats = mapa.get(accountId)!;
      try {
        await this.liquidarConta(slug, accountId, offsets, stats, credencial);
      } catch (err) {
        stats.erros += 1;
        if (!this.registrarCredencial(slug, accountId, err, credencial)) {
          this.logger.error(`Sicredi conciliacao falha slug=${slug} conta=${accountId} ${this.nome(err)}`);
        }
      }
      const linha = this.linha(slug, accountId, tipo, stats);
      this.logger.log(linha);
    }
    return contas.map((conta) => {
      const accountId = Number(conta.id);
      const stats = mapa.get(accountId)!;
      return { slug, accountId, ...stats, linha: this.linha(slug, accountId, tipo, stats) };
    });
  }

  private async reprocessarWebhooks(
    slug: string,
    accountIds: number[],
    mapa: Map<number, Contadores>,
    credencial: Set<number>,
  ): Promise<void> {
    if (!accountIds.length) return;
    const marcas = accountIds.map(() => '?').join(',');
    const logs = await this.dataSource.query(
      `
      SELECT id, account_id, event_ref
      FROM \`provix_isp_${slug}\`.gateway_webhook_logs
      WHERE gateway = 'sicredi'
        AND processed = 0
        AND event_ref IS NOT NULL
        AND attempts < 10
        AND created_at >= NOW() - INTERVAL 7 DAY
        AND account_id IN (${marcas})
      ORDER BY id
      LIMIT 200
    `,
      accountIds,
    );
    for (const log of logs) {
      const accountId = Number(log.account_id);
      const stats = mapa.get(accountId);
      if (!stats || credencial.has(accountId)) continue;
      stats.webhooks_reprocessados += 1;
      try {
        await this.settlement.processarLog(slug, Number(log.id));
        stats.webhooks_ok += 1;
      } catch (err) {
        stats.webhooks_erro += 1;
        this.registrarCredencial(slug, accountId, err, credencial);
      }
    }
  }

  private async liquidarConta(
    slug: string,
    accountId: number,
    offsets: number[],
    stats: Contadores,
    credencial: Set<number>,
  ): Promise<void> {
    const nossos = new Set<string>();
    for (const offset of offsets) {
      if (credencial.has(accountId)) break;
      try {
        const items = await this.sicrediService.listarLiquidadosDia(slug, accountId, this.diaCivil(offset));
        for (const item of items) {
          const nosso = this.nossoNumeroDe(item);
          if (nosso) nossos.add(nosso);
        }
      } catch (err) {
        stats.erros += 1;
        if (this.registrarCredencial(slug, accountId, err, credencial)) break;
        this.logger.error(`Sicredi conciliacao liquidados slug=${slug} conta=${accountId} ${this.nome(err)}`);
      }
    }
    stats.liquidados_api = nossos.size;
    if (!nossos.size || credencial.has(accountId)) {
      if (credencial.has(accountId)) stats.sem_fatura = 0;
      return;
    }
    const lista = [...nossos];
    const porNosso = new Map<string, { id: number; status: string }>();
    for (let i = 0; i < lista.length; i += LOTE_IN) {
      const lote = lista.slice(i, i + LOTE_IN);
      const marcas = lote.map(() => '?').join(',');
      const faturas = await this.dataSource.query(
        `
        SELECT id, status, gateway_charge_id
        FROM \`provix_isp_${slug}\`.invoices
        WHERE gateway = 'sicredi'
          AND payment_account_id = ?
          AND gateway_charge_id IN (${marcas})
      `,
        [accountId, ...lote],
      );
      for (const fatura of faturas) {
        const nosso = String(fatura.gateway_charge_id || '');
        if (nosso && !porNosso.has(nosso)) {
          porNosso.set(nosso, { id: Number(fatura.id), status: String(fatura.status || '').toLowerCase() });
        }
      }
    }
    for (const nosso of lista) {
      if (credencial.has(accountId)) break;
      const fatura = porNosso.get(nosso);
      if (!fatura) {
        stats.sem_fatura += 1;
        continue;
      }
      if (fatura.status === 'paid') {
        stats.ja_pagas += 1;
        continue;
      }
      if (fatura.status === 'cancelled') {
        if (await this.alertaCanceladaJaExiste(slug, fatura.id)) continue;
        try {
          const acao = await this.settlement.conciliarBoleto(slug, accountId, nosso, 'reconciliation');
          this.contarAcao(stats, acao);
        } catch (err) {
          stats.erros += 1;
          if (this.registrarCredencial(slug, accountId, err, credencial)) break;
          this.logger.error(`Sicredi conciliacao fatura=${fatura.id} slug=${slug} ${this.nome(err)}`);
        }
        continue;
      }
      if (fatura.status !== 'pending' && fatura.status !== 'overdue') continue;
      try {
        const acao = await this.settlement.conciliarBoleto(slug, accountId, nosso, 'reconciliation');
        this.contarAcao(stats, acao);
      } catch (err) {
        stats.erros += 1;
        if (this.registrarCredencial(slug, accountId, err, credencial)) break;
        this.logger.error(`Sicredi conciliacao fatura=${fatura.id} slug=${slug} ${this.nome(err)}`);
      }
    }
  }

  private contarAcao(stats: Contadores, acao: string): void {
    if (acao === 'BAIXAR') stats.baixadas += 1;
    else if (acao === 'JA_PAGA') stats.ja_pagas += 1;
    else if (acao !== 'SEM_ACAO') stats.alertas += 1;
  }

  private async alertaCanceladaJaExiste(slug: string, invoiceId: number): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `
      SELECT id
      FROM \`provix_isp_${slug}\`.activity_logs
      WHERE related_object = ?
        AND action LIKE '[ALERTA SICREDI] PAGO_EM_CANCELADA%'
      LIMIT 1
    `,
      [`Fatura #${invoiceId}`],
    );
    return !!row;
  }

  private async listarContas(slug: string): Promise<Array<{ id: number }>> {
    const sandbox = process.env.SICREDI_RECONCILIAR_SANDBOX === '1' ? '' : 'AND sandbox = 0';
    return this.dataSource.query(
      `
      SELECT id
      FROM \`provix_isp_${slug}\`.gateway_configs
      WHERE gateway = 'sicredi' AND active = 1 AND deleted_at IS NULL
      ${sandbox}
    `,
    );
  }

  private registrarCredencial(slug: string, accountId: number, err: unknown, vistos: Set<number>): boolean {
    if (!this.ehCredencial(err)) return false;
    if (vistos.has(accountId)) return true;
    vistos.add(accountId);
    this.logger.error(`Sicredi conciliacao credencial invalida slug=${slug} conta=${accountId}`);
    return true;
  }

  private ehCredencial(err: unknown): boolean {
    return err instanceof SicrediApiError && (err.bankStatus === 401 || err.bankStatus === 403);
  }

  private nossoNumeroDe(item: unknown): string | null {
    if (!item || typeof item !== 'object') return null;
    const row = item as Record<string, unknown>;
    const digitos = String(row.nossoNumero ?? row.nosso_numero ?? '').replace(/\D/g, '');
    return /^\d{9}$/.test(digitos) ? digitos : null;
  }

  private diaCivil(offset: number): Date {
    const hoje = billingTodayString();
    const [ano, mes, dia] = hoje.split('-').map(Number);
    return new Date(Date.UTC(ano, mes - 1, dia + offset, 15, 0, 0));
  }

  private zerar(): Contadores {
    return {
      webhooks_reprocessados: 0,
      webhooks_ok: 0,
      webhooks_erro: 0,
      liquidados_api: 0,
      baixadas: 0,
      ja_pagas: 0,
      alertas: 0,
      sem_fatura: 0,
      erros: 0,
    };
  }

  private linha(slug: string, accountId: number, tipo: string, stats: Contadores): string {
    return [
      `Sicredi conciliacao slug=${slug} conta=${accountId} tipo=${tipo}`,
      `webhooks_reprocessados=${stats.webhooks_reprocessados}`,
      `webhooks_ok=${stats.webhooks_ok}`,
      `webhooks_erro=${stats.webhooks_erro}`,
      `liquidados_api=${stats.liquidados_api}`,
      `baixadas=${stats.baixadas}`,
      `ja_pagas=${stats.ja_pagas}`,
      `alertas=${stats.alertas}`,
      `sem_fatura=${stats.sem_fatura}`,
      `erros=${stats.erros}`,
    ].join(' ');
  }

  private nome(err: unknown): string {
    return err instanceof Error ? err.name : 'erro';
  }
}
