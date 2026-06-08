import { Module } from '@nestjs/common';
import { IspStatsService } from './isp-stats.service';
import { IspStatsController } from './isp-stats.controller';
import { DashboardController } from './dashboard.controller';

@Module({
  providers: [IspStatsService],
  controllers: [IspStatsController, DashboardController],
})
export class IspStatsModule {}
