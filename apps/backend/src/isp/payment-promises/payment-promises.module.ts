import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentPromise } from './payment-promise.entity';
import { ProviderSettings } from './provider-settings.entity';
import { PaymentPromisesService } from './payment-promises.service';
import { PaymentPromisesController } from './payment-promises.controller';

@Module({
  imports: [TypeOrmModule.forFeature([PaymentPromise, ProviderSettings])],
  controllers: [PaymentPromisesController],
  providers: [PaymentPromisesService],
  exports: [PaymentPromisesService],
})
export class PaymentPromisesModule {}
