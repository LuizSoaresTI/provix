import {
  Controller,
  Get,
  Post,
  Body,
  HttpCode,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { TotpService } from '../../auth/totp.service';
import { TotpCodeDto } from '../../auth/auth.controller';

function userId(req: Request): string {
  return String((req.user as { id?: string | number })?.id ?? '');
}

@UseGuards(JwtAuthGuard)
@Controller('isp/2fa')
export class IspTotpController {
  constructor(private readonly totpService: TotpService) {}

  @Get('status')
  status(@ProviderSlug() slug: string, @Req() req: Request) {
    return this.totpService.statusIsp(slug, userId(req));
  }

  @Post('setup')
  @HttpCode(200)
  setup(@ProviderSlug() slug: string, @Req() req: Request) {
    return this.totpService.setupIsp(slug, userId(req));
  }

  @Post('activate')
  @HttpCode(200)
  @SkipThrottle({ 'public-api': true, 'public-api-route': true })
  @Throttle({ auth: { limit: 5, ttl: 60000 } })
  @UseGuards(ThrottlerGuard)
  activate(
    @ProviderSlug() slug: string,
    @Req() req: Request,
    @Body() dto: TotpCodeDto,
  ) {
    return this.totpService.activateIsp(slug, userId(req), dto.code);
  }

  @Post('disable')
  @HttpCode(200)
  @SkipThrottle({ 'public-api': true, 'public-api-route': true })
  @Throttle({ auth: { limit: 5, ttl: 60000 } })
  @UseGuards(ThrottlerGuard)
  disable(
    @ProviderSlug() slug: string,
    @Req() req: Request,
    @Body() dto: TotpCodeDto,
  ) {
    return this.totpService.disableIsp(slug, userId(req), dto.code);
  }

  @Post('regenerate-backup-codes')
  @HttpCode(200)
  regenerate(
    @ProviderSlug() slug: string,
    @Req() req: Request,
    @Body() dto: TotpCodeDto,
  ) {
    return this.totpService.regenerateBackupCodesIsp(slug, userId(req), dto.code);
  }
}
