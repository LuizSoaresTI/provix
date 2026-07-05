import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../../public-api/api-keys/api-keys.module';
import { IspApiKeysController } from './isp-api-keys.controller';

@Module({
  imports: [ApiKeysModule],
  controllers: [IspApiKeysController],
})
export class IspApiKeysModule {}
