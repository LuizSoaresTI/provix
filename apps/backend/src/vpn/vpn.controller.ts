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
  ParseIntPipe,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { VpnService } from './vpn.service';
import { CreateVpnPeerDto } from './dto/create-vpn-peer.dto';

@Controller('vpn')
export class VpnController {
  constructor(private readonly vpnService: VpnService) {}

  @Post('providers/:providerSlug/nas/:nasId/peers')
  @UseGuards(JwtAuthGuard)
  async createPeer(
    @Request() req: { user?: { role?: string; providerSlug?: string } },
    @Param('providerSlug') providerSlug: string,
    @Param('nasId', ParseIntPipe) nasId: number,
    @Body() body: CreateVpnPeerDto,
  ) {
    this.vpnService.assertProviderAccess(req.user ?? {}, providerSlug);
    return this.vpnService.gerarPeer(providerSlug, nasId, body?.routerosVersion);
  }

  @Get('providers/:providerSlug/nas/:nasId/status')
  @UseGuards(JwtAuthGuard)
  async getStatus(
    @Request() req: { user?: { role?: string; providerSlug?: string } },
    @Param('providerSlug') providerSlug: string,
    @Param('nasId', ParseIntPipe) nasId: number,
  ) {
    this.vpnService.assertProviderAccess(req.user ?? {}, providerSlug);
    return this.vpnService.getNasStatus(providerSlug, nasId);
  }

  @Post('providers/:providerSlug/nas/:nasId/peers/reissue-token')
  @UseGuards(JwtAuthGuard)
  async reissueToken(
    @Request() req: { user?: { role?: string; providerSlug?: string } },
    @Param('providerSlug') providerSlug: string,
    @Param('nasId', ParseIntPipe) nasId: number,
  ) {
    this.vpnService.assertProviderAccess(req.user ?? {}, providerSlug);
    return this.vpnService.reemitirTokenProvisionamento(providerSlug, nasId);
  }

  @Get('providers/:providerSlug/nas/:nasId/script')
  @UseGuards(JwtAuthGuard)
  async getActiveScript(
    @Request() req: { user?: { role?: string; providerSlug?: string } },
    @Param('providerSlug') providerSlug: string,
    @Param('nasId', ParseIntPipe) nasId: number,
    @Res() res: Response,
  ) {
    this.vpnService.assertProviderAccess(req.user ?? {}, providerSlug);
    const script = await this.vpnService.obterScriptAtivo(providerSlug, nasId);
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
