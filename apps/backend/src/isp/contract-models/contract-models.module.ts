import { Module } from '@nestjs/common';
import { ContractModelsService } from './contract-models.service';
import { ContractModelsController } from './contract-models.controller';
import { SharedPdfModule } from '../../shared/pdf/shared-pdf.module';

@Module({
  imports: [SharedPdfModule],
  providers: [ContractModelsService],
  controllers: [ContractModelsController],
  exports: [ContractModelsService, SharedPdfModule],
})
export class ContractModelsModule {}
