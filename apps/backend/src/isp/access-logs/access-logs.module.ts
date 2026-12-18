import { Module } from '@nestjs/common';
import { AccessLogsService } from './access-logs.service';
import { AccessLogsController, AccessPresenceController } from './access-logs.controller';

@Module({
  providers: [AccessLogsService],
  controllers: [AccessLogsController, AccessPresenceController],
  exports: [AccessLogsService],
})
export class AccessLogsModule {}
