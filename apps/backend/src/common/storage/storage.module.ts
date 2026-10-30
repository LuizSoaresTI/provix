import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';

/** Pronto para uso futuro. Nenhum fluxo existente chama este servico. */
@Global()
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
