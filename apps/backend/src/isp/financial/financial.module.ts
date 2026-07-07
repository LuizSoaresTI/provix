import { Module } from '@nestjs/common';
import { CarneService } from './carne.service';
import { CarnePdfService } from './carne-pdf.service';
import { FinancialService } from './financial.service';
import { FinancialController } from './financial.controller';
import { GatewaysModule } from '../gateways/gateways.module';
import { IspCompanyModule } from '../company/isp-company.module';
import { SharedPdfModule } from '../../shared/pdf/shared-pdf.module';

@Module({
  imports: [GatewaysModule, IspCompanyModule, SharedPdfModule],
  controllers: [FinancialController],
  providers: [CarneService, CarnePdfService, FinancialService],
  exports: [CarneService, CarnePdfService],
})
export class FinancialModule {}
