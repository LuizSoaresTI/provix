import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { PortalAuthController } from './portal-auth.controller';
import { PortalAuthService } from './portal-auth.service';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';
import { PortalJwtStrategy } from './portal-jwt.strategy';
import { GatewaysModule } from '../isp/gateways/gateways.module';
import { NetworkMaintenancesModule } from '../isp/network-maintenances/network-maintenances.module';
import { ClientsModule } from '../isp/clients/clients.module';

@Module({
  imports: [
    ClientsModule,
    GatewaysModule,
    NetworkMaintenancesModule,
    PassportModule.register({ defaultStrategy: 'portal-jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        secret: config.get('JWT_SECRET'),
        signOptions: { expiresIn: '24h' },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [PortalAuthController, PortalController],
  providers: [PortalAuthService, PortalService, PortalJwtStrategy],
  exports: [PortalService],
})
export class PortalModule {}
