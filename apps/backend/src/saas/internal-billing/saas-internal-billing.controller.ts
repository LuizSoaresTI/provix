import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { SaasInternalBillingService } from './saas-internal-billing.service';
import { SaveSaasBillingConfigDto } from './dto/save-saas-billing-config.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
@Controller('saas')
export class SaasInternalBillingController {
  constructor(private readonly service: SaasInternalBillingService) {}

  @Get('billing-config')
  getConfig() {
    return this.service.getConfig();
  }

  @Post('billing-config')
  saveConfig(@Body() dto: SaveSaasBillingConfigDto) {
    return this.service.saveConfig(dto);
  }

  @Get('invoices/:id/pix')
  generatePix(@Param('id') id: string) {
    return this.service.generatePix(id);
  }
}
