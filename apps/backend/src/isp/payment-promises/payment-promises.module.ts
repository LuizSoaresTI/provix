import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentPromise } from './payment-promise.entity';
import { ProviderSettings } from './provider-settings.entity';
import { PaymentPromisesService } from './payment-promises.service';
import { PaymentPromisesController } from './payment-promises.controller';
import { ContractsModule } from '../contracts/contracts.module';
import { ClientsModule } from '../clients/clients.module';

@Module({
  imports: [TypeOrmModule.forFeature([PaymentPromise, ProviderSettings]), ContractsModule, ClientsModule],
  controllers: [PaymentPromisesController],
  providers: [PaymentPromisesService],
  exports: [PaymentPromisesService],
})
export class PaymentPromisesModule {}
