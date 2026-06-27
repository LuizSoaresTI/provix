import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NasService } from './nas.service';
import { NasController } from './nas.controller';
import { MikrotikService } from './mikrotik.service';
import { Nas } from './nas.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Nas])],
  providers: [NasService, MikrotikService],
  controllers: [NasController],
  exports: [NasService, MikrotikService],
})
export class NasModule {}
