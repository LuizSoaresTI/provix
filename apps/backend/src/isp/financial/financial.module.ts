import { Module } from '@nestjs/common';
import { CarneService } from './carne.service';
import { GatewaysModule } from '../gateways/gateways.module';
import { IspCompanyModule } from '../company/isp-company.module';

@Module({
  imports: [GatewaysModule, IspCompanyModule],
  providers: [CarneService],
  exports: [CarneService],
})
export class FinancialModule {}
