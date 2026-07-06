import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule } from '../../isp/clients/clients.module';
import { NocSupportController } from './noc-support.controller';
import { NocSupportService } from './noc-support.service';

@Module({
  imports: [
    ClientsModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        secret: config.get('JWT_SECRET'),
        signOptions: { expiresIn: config.get('JWT_EXPIRES_IN', '8h') },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [NocSupportController],
  providers: [NocSupportService],
  exports: [NocSupportService],
})
export class NocSupportModule {}
