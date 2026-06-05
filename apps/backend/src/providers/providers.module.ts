import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Provider } from './provider.entity';
import { SaasPlan } from './saas-plan.entity';
import { ProvidersService } from './providers.service';
import { ProvidersController } from './providers.controller';
import { SchemaService } from '../database/schema.service';

@Module({
  imports: [TypeOrmModule.forFeature([Provider, SaasPlan])],
  controllers: [ProvidersController],
  providers: [ProvidersService, SchemaService],
  exports: [ProvidersService],
})
export class ProvidersModule {}
