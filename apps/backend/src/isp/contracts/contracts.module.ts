import { Module } from '@nestjs/common';
import { ContractsService } from './contracts.service';
import { ContractsController } from './contracts.controller';
import { ServiceOrdersModule } from '../service-orders/service-orders.module';
import { NasModule } from '../nas/nas.module';
import { PppoeModule } from '../pppoe/pppoe.module';
import { ClientsModule } from '../clients/clients.module';
import { ContractModelsModule } from '../contract-models/contract-models.module';
import { TemplatesService } from './templates/templates.service';
import { TemplatesController } from './templates/templates.controller';
import { GatewaysModule } from '../gateways/gateways.module';

@Module({
  imports: [ServiceOrdersModule, NasModule, PppoeModule, ClientsModule, ContractModelsModule, GatewaysModule],
  providers: [ContractsService, TemplatesService],
  controllers: [ContractsController, TemplatesController],
  exports: [ContractsService],
})
export class ContractsModule {}
