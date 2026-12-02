import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ComodatoModule } from '../comodato/comodato.module';
import { ContractsModule } from '../contracts/contracts.module';
import { MessagingModule } from '../messaging/messaging.module';
import { ContractSignaturesController } from './contract-signatures.controller';
import { ContractSignaturesService } from './contract-signatures.service';
import { PublicContractSignaturesController } from './public-contract-signatures.controller';

@Module({
  imports: [ContractsModule, ComodatoModule, MessagingModule, ClientsModule],
  controllers: [ContractSignaturesController, PublicContractSignaturesController],
  providers: [ContractSignaturesService],
})
export class ContractSignaturesModule {}
