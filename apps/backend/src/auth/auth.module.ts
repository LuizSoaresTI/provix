import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { PermissionsGuard } from './permissions.guard';
import { RolesGuard } from './roles.guard';
import { TotpService } from './totp.service';
import { UsersModule } from '../users/users.module';
import { ProvidersModule } from '../providers/providers.module';
import { AccessLogsModule } from '../isp/access-logs/access-logs.module';
import { IspUsersModule } from '../isp/users/users.module';
import { IspTotpController } from '../isp/2fa/isp-totp.controller';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        secret: config.get('JWT_SECRET'),
        signOptions: { expiresIn: config.get('JWT_EXPIRES_IN', '8h') },
      }),
      inject: [ConfigService],
    }),
    UsersModule,
    ProvidersModule,
    AccessLogsModule,
    IspUsersModule,
  ],
  controllers: [AuthController, IspTotpController],
  providers: [AuthService, JwtStrategy, PermissionsGuard, RolesGuard, TotpService],
  exports: [AuthService, PermissionsGuard, TotpService],
})
export class AuthModule {}
