import { Module } from '@nestjs/common';
import { IspStatsService } from './isp-stats.service';
import { IspStatsController } from './isp-stats.controller';

@Module({
  providers: [IspStatsService],
  controllers: [IspStatsController],
})
export class IspStatsModule {}
