import { Module } from '@nestjs/common';
import { MkauthImportController } from './mkauth-import.controller';
import { MkauthImportService } from './mkauth-import.service';

@Module({
  controllers: [MkauthImportController],
  providers: [MkauthImportService],
})
export class MkauthImportModule {}
