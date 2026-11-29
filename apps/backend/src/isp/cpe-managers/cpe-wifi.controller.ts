import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CpeWifiService } from './cpe-wifi.service';
import { SetWifiChannelDto } from './dto/set-wifi-channel.dto';
import { SetWifiDto } from './dto/set-wifi.dto';

@Controller('isp/contracts/:contractId/tr069')
@UseGuards(JwtAuthGuard)
export class CpeWifiController {
  constructor(private readonly cpeWifiService: CpeWifiService) {}

  @Get()
  status(@ProviderSlug() slug: string, @Param('contractId', ParseIntPipe) contractId: number) {
    return this.cpeWifiService.status(slug, contractId);
  }

  @Post('atualizar')
  refresh(@ProviderSlug() slug: string, @Param('contractId', ParseIntPipe) contractId: number) {
    return this.cpeWifiService.status(slug, contractId, true);
  }

  @Post('sincronizar')
  sync(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Request() req: { user?: { id?: number | string; name?: string; email?: string } },
  ) {
    return this.cpeWifiService.sync(slug, contractId, this.actor(req));
  }

  @Post('reiniciar')
  reboot(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Request() req: { user?: { id?: number | string; name?: string; email?: string } },
  ) {
    return this.cpeWifiService.reboot(slug, contractId, this.actor(req));
  }

  @Post('wifi/canal')
  setChannel(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body() dto: SetWifiChannelDto,
    @Request() req: { user?: { id?: number | string; name?: string; email?: string } },
  ) {
    return this.cpeWifiService.setChannel(slug, contractId, dto.band, dto.channel, this.actor(req));
  }

  @Post('wifi')
  setWifi(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body() dto: SetWifiDto,
    @Request() req: { user?: { id?: number | string; name?: string; email?: string } },
  ) {
    return this.cpeWifiService.setWifi(
      slug,
      contractId,
      { ssid: dto.ssid, password: dto.password, apply5g: dto.apply_5g },
      {
        userId: req.user?.id != null ? String(req.user.id) : undefined,
        userName: req.user?.name || req.user?.email,
      },
    );
  }

  private actor(req: { user?: { id?: number | string; name?: string; email?: string } }) {
    return {
      userId: req.user?.id != null ? String(req.user.id) : undefined,
      userName: req.user?.name || req.user?.email,
    };
  }
}
