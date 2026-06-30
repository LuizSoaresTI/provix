import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { SaasPricingTiersService } from './saas-pricing-tiers.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
@Controller('saas/providers')
export class SaasProvidersBillingController {
  constructor(private readonly pricingTiersService: SaasPricingTiersService) {}

  @Get(':id/billing-suggestion')
  getBillingSuggestion(@Param('id') id: string) {
    return this.pricingTiersService.getBillingSuggestion(id);
  }
}
