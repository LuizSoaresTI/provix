import { Body, Controller, Param, Post, Request } from '@nestjs/common';
import { PortalAuthService } from './portal-auth.service';
import { ExchangeSupportTokenDto } from './dto/exchange-support-token.dto';
import { getClientIp } from '../common/client-ip';

@Controller('portal/:slug/auth')
export class PortalAuthController {
  constructor(private portalAuthService: PortalAuthService) {}

  @Post('login')
  login(
    @Param('slug') slug: string,
    @Body('cpf_cnpj') cpfCnpj: string,
    @Body('password') password: string,
    @Request() req: any,
  ) {
    return this.portalAuthService.login(slug, cpfCnpj, password, getClientIp(req));
  }

  @Post('exchange-support-token')
  exchangeSupportToken(
    @Param('slug') slug: string,
    @Body() dto: ExchangeSupportTokenDto,
  ) {
    return this.portalAuthService.exchangeSupportToken(slug, dto.token);
  }
}
