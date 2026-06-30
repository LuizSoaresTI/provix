import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SaasPricingTier } from './saas-pricing-tier.entity';
import { SaasPricingTiersService } from './saas-pricing-tiers.service';
import { SaasPricingTiersController } from './saas-pricing-tiers.controller';
import { SaasProvidersBillingController } from './saas-providers-billing.controller';
import { Provider } from '../../providers/provider.entity';

@Module({
  imports: [TypeOrmModule.forFeature([SaasPricingTier, Provider])],
  providers: [SaasPricingTiersService],
  controllers: [SaasPricingTiersController, SaasProvidersBillingController],
  exports: [SaasPricingTiersService],
})
export class SaasPricingTiersModule {}
