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
import { OltModule } from '../olt/olt.module';
import { OccurrencesModule } from '../occurrences/occurrences.module';
import { PortalModule } from '../../portal/portal.module';
import { RemoteAccessService } from '../network/remote-access/remote-access.service';
import { RemoteAccessController } from '../network/remote-access/remote-access.controller';
import { FinancialModule } from '../financial/financial.module';

@Module({
  imports: [ServiceOrdersModule, NasModule, PppoeModule, ClientsModule, ContractModelsModule, GatewaysModule, OltModule, OccurrencesModule, PortalModule, FinancialModule],
  providers: [ContractsService, TemplatesService, RemoteAccessService],
  controllers: [ContractsController, TemplatesController, RemoteAccessController],
  exports: [ContractsService],
})
export class ContractsModule {}
