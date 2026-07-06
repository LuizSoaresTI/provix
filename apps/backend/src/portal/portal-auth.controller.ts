import { Body, Controller, Param, Post } from '@nestjs/common';
import { PortalAuthService } from './portal-auth.service';
import { ExchangeSupportTokenDto } from './dto/exchange-support-token.dto';

@Controller('portal/:slug/auth')
export class PortalAuthController {
  constructor(private portalAuthService: PortalAuthService) {}

  @Post('login')
  login(
    @Param('slug') slug: string,
    @Body('cpf_cnpj') cpfCnpj: string,
    @Body('password') password: string,
  ) {
    return this.portalAuthService.login(slug, cpfCnpj, password);
  }

  @Post('exchange-support-token')
  exchangeSupportToken(
    @Param('slug') slug: string,
    @Body() dto: ExchangeSupportTokenDto,
  ) {
    return this.portalAuthService.exchangeSupportToken(slug, dto.token);
  }
}
