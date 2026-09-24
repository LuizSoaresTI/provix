import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { CompanyFinanceModule } from '../company-finance/company-finance.module';

@Module({
  imports: [CompanyFinanceModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class IspUsersModule {}
