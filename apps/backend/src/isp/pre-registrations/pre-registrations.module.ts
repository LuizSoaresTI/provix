import { Module } from '@nestjs/common';
import { GeocodingModule } from '../../geocoding/geocoding.module';
import { ClientsModule } from '../clients/clients.module';
import { ContractsModule } from '../contracts/contracts.module';
import { PreRegistrationsController } from './pre-registrations.controller';
import { PreRegistrationsService } from './pre-registrations.service';
import { PublicPreRegistrationsController } from './public-pre-registrations.controller';

@Module({
  imports: [ClientsModule, ContractsModule, GeocodingModule],
  controllers: [PreRegistrationsController, PublicPreRegistrationsController],
  providers: [PreRegistrationsService],
  exports: [PreRegistrationsService],
})
export class PreRegistrationsModule {}
