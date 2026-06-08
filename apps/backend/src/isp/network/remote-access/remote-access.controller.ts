import { Controller, Get, Post, Delete, Param, Body, ParseIntPipe, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../../common/decorators/provider-slug.decorator';
import { RemoteAccessService } from './remote-access.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/contracts/:contractId/remote-access')
export class RemoteAccessController {
  constructor(private remoteAccessService: RemoteAccessService) {}

  @Get()
  getAccessData(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    return this.remoteAccessService.getAccessData(slug, contractId);
  }

  @Post('nat')
  createNat(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body('client_ip') clientIp: string,
    @Body('duration_minutes') durationMinutes: number,
  ) {
    return this.remoteAccessService.createNatRule(
      slug,
      contractId,
      clientIp,
      durationMinutes || 30,
    );
  }

  @Delete('nat')
  removeNat(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body('comment') comment: string,
  ) {
    return this.remoteAccessService.removeNatRule(slug, contractId, comment);
  }
}
