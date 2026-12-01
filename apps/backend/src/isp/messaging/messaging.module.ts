import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GatewaysModule } from '../gateways/gateways.module';
import { MessagingConfig } from './messaging-config.entity';
import { MessagingAlertRule } from './messaging-alert-rule.entity';
import { MessagingLog } from './messaging-log.entity';
import { MessagingConfigsService } from './messaging-configs.service';
import { MessagingSenderService } from './messaging-sender.service';
import { MessagingController } from './messaging.controller';
import { MessagingAlertsController } from './messaging-alerts.controller';
import { MessagingLogsController } from './messaging-logs.controller';
import { HttpGenericDriver } from './drivers/http-generic.driver';
import { RdNexusDriver } from './drivers/rd-nexus.driver';
import { DriverRegistryService } from './drivers/driver-registry.service';
import { MessagingAlertRulesService } from './messaging-alert-rules.service';
import { MessagingAlertSchedulerService } from './messaging-alert-scheduler.service';
import { MessagingInvoiceBoletoService } from './messaging-invoice-boleto.service';
import { MessagingLogsService } from './messaging-logs.service';
import { MessagingSendInvoiceService } from './messaging-send-invoice.service';
import { MessagingSendController } from './messaging-send.controller';
import { MessagingBulkCampaign } from './messaging-bulk-campaign.entity';
import { MessagingBulkRecipient } from './messaging-bulk-recipient.entity';
import { MessagingBulkCampaignsService } from './messaging-bulk-campaigns.service';
import { MessagingBulkSchedulerService } from './messaging-bulk-scheduler.service';
import { MessagingBulkController } from './messaging-bulk.controller';

@Module({
  imports: [
    GatewaysModule,
    TypeOrmModule.forFeature([
      MessagingConfig,
      MessagingAlertRule,
      MessagingLog,
      MessagingBulkCampaign,
      MessagingBulkRecipient,
    ]),
  ],
  controllers: [
    MessagingController,
    MessagingAlertsController,
    MessagingLogsController,
    MessagingSendController,
    MessagingBulkController,
  ],
  providers: [
    MessagingConfigsService,
    MessagingSenderService,
    MessagingAlertRulesService,
    MessagingAlertSchedulerService,
    MessagingInvoiceBoletoService,
    MessagingLogsService,
    MessagingSendInvoiceService,
    MessagingBulkCampaignsService,
    MessagingBulkSchedulerService,
    HttpGenericDriver,
    RdNexusDriver,
    DriverRegistryService,
  ],
  exports: [
    MessagingConfigsService,
    MessagingSenderService,
    MessagingAlertRulesService,
    MessagingAlertSchedulerService,
    MessagingBulkCampaignsService,
    MessagingBulkSchedulerService,
  ],
})
export class MessagingModule {}
