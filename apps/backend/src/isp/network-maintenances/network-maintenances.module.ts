import { Module } from '@nestjs/common';
import { NetworkMaintenancesController } from './network-maintenances.controller';
import { NetworkMaintenancesService } from './network-maintenances.service';

@Module({
  controllers: [NetworkMaintenancesController],
  providers: [NetworkMaintenancesService],
  exports: [NetworkMaintenancesService],
})
export class NetworkMaintenancesModule {}
