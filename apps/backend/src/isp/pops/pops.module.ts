import { Module } from '@nestjs/common';
import { PopsService } from './pops.service';
import { PopsController } from './pops.controller';

@Module({
  providers: [PopsService],
  controllers: [PopsController],
  exports: [PopsService],
})
export class PopsModule {}
