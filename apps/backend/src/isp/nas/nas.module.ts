import { Module } from '@nestjs/common';
import { NasService } from './nas.service';
import { NasController } from './nas.controller';
import { MikrotikService } from './mikrotik.service';

@Module({
  providers: [NasService, MikrotikService],
  controllers: [NasController],
  exports: [NasService, MikrotikService],
})
export class NasModule {}
