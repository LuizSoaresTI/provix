import { Module } from '@nestjs/common';
import { CpeManagersModule } from '../cpe-managers/cpe-managers.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [CpeManagersModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
