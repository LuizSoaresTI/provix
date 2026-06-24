import { Module } from '@nestjs/common';
import { ContractModelsModule } from '../contract-models/contract-models.module';
import { ComodatoController } from './comodato.controller';
import { ComodatoService } from './comodato.service';

@Module({
  imports: [ContractModelsModule],
  controllers: [ComodatoController],
  providers: [ComodatoService],
  exports: [ComodatoService],
})
export class ComodatoModule {}
