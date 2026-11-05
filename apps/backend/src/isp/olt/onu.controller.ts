import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { getClientIp } from '../../common/client-ip';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { ProvisionOnuDto } from './dto/provision-onu.dto';
import { RemoveOnuDto } from './dto/remove-onu.dto';
import { SaveOnuDto } from './dto/save-onu.dto';
import { OnuService } from './onu.service';

@Controller('isp/contracts/:contractId/onu')
@UseGuards(JwtAuthGuard)
export class OnuController {
  constructor(private readonly onuService: OnuService) {}

  @Get()
  findByContract(@ProviderSlug() slug: string, @Param('contractId') contractId: string) {
    return this.onuService.findByContract(slug, contractId);
  }

  @Post()
  saveOnu(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
    @Body() dto: SaveOnuDto,
  ) {
    return this.onuService.saveOnu(slug, contractId, dto);
  }

  @Post('provision')
  provision(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
    @Body() dto: ProvisionOnuDto,
    @Request() req: any,
  ) {
    return this.onuService.provision(
      slug,
      contractId,
      dto.template_id,
      dto.onu_data,
      req.user?.id,
      getClientIp(req) || undefined,
      dto.configure_wan === true,
    );
  }

  @Post('remove')
  remove(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
    @Body() dto: RemoveOnuDto,
    @Request() req: any,
  ) {
    return this.onuService.remove(
      slug,
      contractId,
      req.user?.id,
      getClientIp(req) || undefined,
      dto.fiber_disconnected_confirmed,
    );
  }

  @Post('reset')
  reset(
    @ProviderSlug() slug: string,
    @Param('contractId') contractId: string,
    @Request() req: any,
  ) {
    return this.onuService.reset(
      slug,
      contractId,
      req.user?.id,
      getClientIp(req) || undefined,
    );
  }

  @Get('status')
  checkStatus(@ProviderSlug() slug: string, @Param('contractId') contractId: string) {
    return this.onuService.checkStatus(slug, contractId);
  }
}
