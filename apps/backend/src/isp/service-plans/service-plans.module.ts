import { Module } from '@nestjs/common';
import { ServicePlansService } from './service-plans.service';
import { ServicePlansController } from './service-plans.controller';

@Module({
  providers: [ServicePlansService],
  controllers: [ServicePlansController],
  exports: [ServicePlansService],
})
export class ServicePlansModule {}
