import { Module } from '@nestjs/common';
import { AnatelDiciController } from './anatel-dici.controller';
import { AnatelDiciService } from './anatel-dici.service';

@Module({
  controllers: [AnatelDiciController],
  providers: [AnatelDiciService],
})
export class AnatelModule {}
