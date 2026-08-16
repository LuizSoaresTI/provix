import { Module } from '@nestjs/common';
import { PppoeService } from './pppoe.service';
import { PppoeController } from './pppoe.controller';
import { ClientTrafficController } from './client-traffic.controller';
import { NasModule } from '../nas/nas.module';
import { RadiusModule } from '../radius/radius.module';

@Module({
  imports: [NasModule, RadiusModule],
  providers: [PppoeService],
  controllers: [PppoeController, ClientTrafficController],
  exports: [PppoeService],
})
export class PppoeModule {}
