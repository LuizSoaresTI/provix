import { Module, forwardRef } from '@nestjs/common';
import { GatewaysController } from './gateways.controller';
import { GatewaysService } from './gateways.service';
import { GatewayAccountsService } from './gateway-accounts.service';
import { EfiService } from './efi/efi.service';
import { EfiWebhookController } from './efi/efi-webhook.controller';
import { AsaasService } from './asaas/asaas.service';
import { AsaasWebhookController } from './asaas/asaas-webhook.controller';
import { SicoobService } from './sicoob/sicoob.service';
import { SicoobWebhookController } from './sicoob/sicoob-webhook.controller';
import { InternalBillingService } from './internal/internal-billing.service';
import { HybridBoletoService } from './internal/hybrid-boleto.service';
import { IspCompanyModule } from '../company/isp-company.module';
import { ClientsModule } from '../clients/clients.module';

@Module({
  imports: [forwardRef(() => ClientsModule), IspCompanyModule],
  controllers: [GatewaysController, EfiWebhookController, AsaasWebhookController, SicoobWebhookController],
  providers: [GatewaysService, GatewayAccountsService, EfiService, AsaasService, SicoobService, InternalBillingService, HybridBoletoService],
  exports: [GatewaysService, GatewayAccountsService, EfiService, AsaasService, SicoobService, InternalBillingService, HybridBoletoService],
})
export class GatewaysModule {}
