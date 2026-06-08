import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { AuthorizedOnusController } from './authorized-onus.controller';
import { AuthorizedOnusService } from './authorized-onus.service';
import { OltController } from './olt.controller';
import { OltService } from './olt.service';
import { OnuController } from './onu.controller';
import { OnuService } from './onu.service';
import { OltTemplatesController } from './olt-templates.controller';
import { OltTemplatesService } from './olt-templates.service';
import { SshExecutorService } from './ssh-executor.service';

@Module({
  imports: [ClientsModule],
  controllers: [
    OltController,
    OnuController,
    OltTemplatesController,
    AuthorizedOnusController,
  ],
  providers: [
    OltService,
    OnuService,
    SshExecutorService,
    OltTemplatesService,
    AuthorizedOnusService,
  ],
  exports: [OltService, OnuService, OltTemplatesService, AuthorizedOnusService],
})
export class OltModule {}
