import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PppoeService } from '../pppoe/pppoe.service';

@Injectable()
export class PppoeSessionsSchedulerService {
  private readonly logger = new Logger(PppoeSessionsSchedulerService.name);
  private enforceRunning = false;
  private releasePaidRunning = false;
  private sessionSyncRunning = false;
  private authLogSyncRunning = false;

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private pppoeService: PppoeService,
  ) {}

  /** A cada 1 minuto — suspenso fica bloqueado; ativo que ainda esta em profile suspenso volta ao plano. */
  @Cron('* * * * *')
  async enforceSuspendedBlocks(): Promise<void> {
    if (this.enforceRunning) return;
    this.enforceRunning = true;
    try {
      await this.pppoeService.enforceAllSuspendedForAllProviders();
    } catch (err: any) {
      this.logger.error(`Falha ao reaplicar bloqueio de suspensos — ${err?.message || err}`);
    } finally {
      this.enforceRunning = false;
    }
  }

  /**
   * A cada 1 minuto, separado da varredura geral.
   * So entra no Mikrotik se houver contrato pago ainda no IP de bloqueio.
   * Teto pratico: a baixa ja tenta derrubar na hora; esta passagem cobre a falha em ate 1 minuto.
   */
  @Cron('* * * * *')
  async releasePaidBlockSessions(): Promise<void> {
    if (this.releasePaidRunning) return;
    this.releasePaidRunning = true;
    try {
      await this.pppoeService.releaseRecentlyPaidBlockSessions();
    } catch (err: any) {
      this.logger.error(`Falha ao liberar IP apos baixa — ${err?.message || err}`);
    } finally {
      this.releasePaidRunning = false;
    }
  }

  /** A cada 1 minuto — online/offline no banco, sem esperar a fila de suspensao. */
  @Cron('* * * * *')
  async syncPppoeSessions(): Promise<void> {
    if (this.sessionSyncRunning) {
      this.logger.warn('Scheduler PPPoE de sessoes ainda em execucao — ciclo ignorado');
      return;
    }
    this.sessionSyncRunning = true;
    try {
      await this.runSync('cron', { sessions: true, authLogs: false });
    } finally {
      this.sessionSyncRunning = false;
    }
  }

  /** A cada 5 minutos — logs PPP do Mikrotik. Nao segura o status online/offline. */
  @Cron('*/5 * * * *')
  async pullPppoeAuthLogs(): Promise<void> {
    if (this.authLogSyncRunning) return;
    this.authLogSyncRunning = true;
    try {
      await this.runSync('cron-logs', { sessions: false, authLogs: true });
    } finally {
      this.authLogSyncRunning = false;
    }
  }

  /** Execucao manual (testes ou diagnostico). */
  async runSync(
    trigger = 'manual',
    options?: { sessions?: boolean; authLogs?: boolean },
  ): Promise<void> {
    this.logger.log(`Scheduler PPPoE Mikrotik iniciado (${trigger})`);

    const providers = await this.dataSource.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
    );

    for (const provider of providers) {
      const slug = String(provider.slug);
      try {
        const results = await this.pppoeService.syncAllNasSessionsForProvider(slug, options);
        for (const row of results) {
          if (row.ok && row.stats) {
            this.logger.log(
              `${slug} NAS ${row.nas_name} (${row.nas_id}): pppoe_sessions mikrotik=${row.stats.mikrotik_active} abertas=${row.stats.opened} atualizadas=${row.stats.updated} fechadas=${row.stats.closed}`,
            );
          } else if (!row.ok) {
            this.logger.error(
              `${slug} NAS ${row.nas_name} (${row.nas_id}): falha na sincronizacao — ${row.error}`,
            );
          }
          if (row.auth_logs?.ok) {
            this.logger.log(
              `${slug} NAS ${row.nas_name} (${row.nas_id}): Mikrotik logs PPP capturados=${row.auth_logs.captured ?? 0} lidos=${row.auth_logs.scanned ?? 0}`,
            );
          } else if (row.auth_logs && !row.auth_logs.ok) {
            this.logger.error(
              `${slug} NAS ${row.nas_name} (${row.nas_id}): falha na leitura de Mikrotik logs PPP — ${row.auth_logs.error}`,
            );
          }
        }
      } catch (err: any) {
        this.logger.error(`${slug}: erro no scheduler PPPoE — ${err?.message || err}`);
      }
    }

    this.logger.log(`Scheduler PPPoE Mikrotik concluido (${trigger})`);
  }
}
