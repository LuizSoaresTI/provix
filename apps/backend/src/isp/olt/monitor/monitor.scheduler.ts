import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { MonitorService } from './monitor.service';

@Injectable()
export class MonitorScheduler {
  private readonly logger = new Logger(MonitorScheduler.name);

  constructor(private readonly monitor: MonitorService) {}

  @Cron('*/5 * * * *')
  async poll(): Promise<void> {
    try {
      await this.monitor.pollAllProviders();
    } catch (err) {
      this.logger.error(`Ciclo de monitoramento falhou — ${(err as Error).message || err}`);
    }
  }

  @Cron('15 * * * *')
  async retain(): Promise<void> {
    try {
      await this.monitor.purgeOldSamples();
    } catch (err) {
      this.logger.error(`Retencao de RX falhou — ${(err as Error).message || err}`);
    }
  }
}
