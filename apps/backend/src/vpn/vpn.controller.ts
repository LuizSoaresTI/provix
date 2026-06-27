import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Request,
  Res,
  NotFoundException,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { VpnService } from './vpn.service';
import { CreateVpnPeerDto } from './dto/create-vpn-peer.dto';

@Controller('vpn')
export class VpnController {
  constructor(private readonly vpnService: VpnService) {}

  @Post('providers/:providerSlug/peers')
  @UseGuards(JwtAuthGuard)
  async createPeer(
    @Request() req: { user?: { role?: string; providerSlug?: string } },
    @Param('providerSlug') providerSlug: string,
    @Body() body: CreateVpnPeerDto,
  ) {
    this.vpnService.assertProviderAccess(req.user ?? {}, providerSlug);
    return this.vpnService.gerarPeer(providerSlug, body?.routerosVersion);
  }

  @Get('providers/:providerSlug/status')
  @UseGuards(JwtAuthGuard)
  async getStatus(
    @Request() req: { user?: { role?: string; providerSlug?: string } },
    @Param('providerSlug') providerSlug: string,
  ) {
    this.vpnService.assertProviderAccess(req.user ?? {}, providerSlug);
    return this.vpnService.getProviderStatus(providerSlug);
  }

  @Post('providers/:providerSlug/peers/reissue-token')
  @UseGuards(JwtAuthGuard)
  async reissueToken(
    @Request() req: { user?: { role?: string; providerSlug?: string } },
    @Param('providerSlug') providerSlug: string,
  ) {
    this.vpnService.assertProviderAccess(req.user ?? {}, providerSlug);
    return this.vpnService.reemitirTokenProvisionamento(providerSlug);
  }

  @Get('providers/:providerSlug/script')
  @UseGuards(JwtAuthGuard)
  async getActiveScript(
    @Request() req: { user?: { role?: string; providerSlug?: string } },
    @Param('providerSlug') providerSlug: string,
    @Res() res: Response,
  ) {
    this.vpnService.assertProviderAccess(req.user ?? {}, providerSlug);
    const script = await this.vpnService.obterScriptAtivo(providerSlug);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="provix-vpn.rsc"');
    res.send(script);
  }

  @Get('provisioning/:token')
  async downloadProvisioningScript(
    @Param('token') token: string,
    @Res() res: Response,
  ) {
    try {
      const script = await this.vpnService.gerarScriptRouterOS(token);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="provix-vpn.rsc"',
      );
      res.send(script);
    } catch {
      throw new NotFoundException();
    }
  }
}
