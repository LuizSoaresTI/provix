import { Module } from '@nestjs/common';
import { PppoeService } from './pppoe.service';
import { PppoeController } from './pppoe.controller';
import { ClientTrafficController } from './client-traffic.controller';
import { NasModule } from '../nas/nas.module';
import { RadiusModule } from '../radius/radius.module';
import { ClientsModule } from '../clients/clients.module';

@Module({
  imports: [NasModule, RadiusModule, ClientsModule],
  providers: [PppoeService],
  controllers: [PppoeController, ClientTrafficController],
  exports: [PppoeService],
})
export class PppoeModule {}
