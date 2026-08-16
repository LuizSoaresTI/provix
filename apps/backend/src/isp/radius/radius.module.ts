import { Module } from '@nestjs/common';
import { RadiusService } from './radius.service';

@Module({
  providers: [RadiusService],
  exports: [RadiusService],
})
export class RadiusModule {}
