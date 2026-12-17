import { Module } from '@nestjs/common';
import { PppoeModule } from '../pppoe/pppoe.module';
import { ConsultaController } from './consulta.controller';
import { ConsultaService } from './consulta.service';

@Module({
  imports: [PppoeModule],
  controllers: [ConsultaController],
  providers: [ConsultaService],
  exports: [ConsultaService],
})
export class ConsultaModule {}