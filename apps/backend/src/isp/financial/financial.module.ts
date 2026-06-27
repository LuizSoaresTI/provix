import { Module } from '@nestjs/common';
import { CarneService } from './carne.service';
import { FinancialService } from './financial.service';
import { FinancialController } from './financial.controller';
import { GatewaysModule } from '../gateways/gateways.module';
import { IspCompanyModule } from '../company/isp-company.module';

@Module({
  imports: [GatewaysModule, IspCompanyModule],
  controllers: [FinancialController],
  providers: [CarneService, FinancialService],
  exports: [CarneService],
})
export class FinancialModule {}
