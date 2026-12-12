import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ClientsModule } from '../clients/clients.module';
import { AuthorizedOnusController } from './authorized-onus.controller';
import { AuthorizedOnusService } from './authorized-onus.service';
import { OltController } from './olt.controller';
import { OltParksProfilesService } from './olt-parks-profiles.service';
import { OltService } from './olt.service';
import { OnuController } from './onu.controller';
import { OnuService } from './onu.service';
import { OltTemplatesController } from './olt-templates.controller';
import { OltTemplatesService } from './olt-templates.service';
import { SshExecutorService } from './ssh-executor.service';
import { MonitorController } from './monitor/monitor.controller';
import { MonitorScheduler } from './monitor/monitor.scheduler';
import { MonitorService } from './monitor/monitor.service';

@Module({
  imports: [ClientsModule, HttpModule],
  controllers: [
    OltController,
    OnuController,
    OltTemplatesController,
    AuthorizedOnusController,
    MonitorController,
  ],
  providers: [
    OltService,
    OltParksProfilesService,
    OnuService,
    SshExecutorService,
    OltTemplatesService,
    AuthorizedOnusService,
    MonitorService,
    MonitorScheduler,
  ],
  exports: [OltService, OnuService, OltTemplatesService, AuthorizedOnusService, OltParksProfilesService],
})
export class OltModule {}
