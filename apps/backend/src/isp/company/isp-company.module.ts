import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Provider } from '../../providers/provider.entity';
import { IspCompanyService } from './isp-company.service';
import { IspCompanyController } from './isp-company.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Provider])],
  controllers: [IspCompanyController],
  providers: [IspCompanyService],
  exports: [IspCompanyService],
})
export class IspCompanyModule {}
