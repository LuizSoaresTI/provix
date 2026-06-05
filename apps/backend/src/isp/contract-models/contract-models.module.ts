import { Module } from '@nestjs/common';
import { ContractModelsService } from './contract-models.service';
import { ContractModelsController } from './contract-models.controller';
import { PdfService } from './pdf.service';

@Module({
  providers: [ContractModelsService, PdfService],
  controllers: [ContractModelsController],
  exports: [ContractModelsService, PdfService],
})
export class ContractModelsModule {}
