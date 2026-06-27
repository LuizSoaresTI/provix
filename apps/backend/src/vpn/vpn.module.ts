import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VpnPeer } from './vpn-peer.entity';
import { VpnService } from './vpn.service';
import { VpnController } from './vpn.controller';

@Module({
  imports: [TypeOrmModule.forFeature([VpnPeer])],
  controllers: [VpnController],
  providers: [VpnService],
  exports: [VpnService],
})
export class VpnModule {}
