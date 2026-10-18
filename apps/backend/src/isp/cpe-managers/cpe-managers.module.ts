import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { CpeManagersController } from './cpe-managers.controller';
import { CpeManagersService } from './cpe-managers.service';
import { CpeWifiController } from './cpe-wifi.controller';
import { CpeWifiService } from './cpe-wifi.service';

@Module({
  imports: [ClientsModule],
  controllers: [CpeManagersController, CpeWifiController],
  providers: [CpeManagersService, CpeWifiService],
  exports: [CpeManagersService, CpeWifiService],
})
export class CpeManagersModule {}
