import { Module } from '@nestjs/common';
import { PppoeService } from './pppoe.service';
import { PppoeController } from './pppoe.controller';
import { NasModule } from '../nas/nas.module';

@Module({
  imports: [NasModule],
  providers: [PppoeService],
  controllers: [PppoeController],
  exports: [PppoeService],
})
export class PppoeModule {}
