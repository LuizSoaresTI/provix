import { Module, forwardRef } from '@nestjs/common';
import { GatewaysController } from './gateways.controller';
import { GatewaysService } from './gateways.service';
import { EfiService } from './efi/efi.service';
import { EfiWebhookController } from './efi/efi-webhook.controller';
import { AsaasService } from './asaas/asaas.service';
import { AsaasWebhookController } from './asaas/asaas-webhook.controller';
import { InternalBillingService } from './internal/internal-billing.service';
import { HybridBoletoService } from './internal/hybrid-boleto.service';
import { IspCompanyModule } from '../company/isp-company.module';
import { ClientsModule } from '../clients/clients.module';

@Module({
  imports: [forwardRef(() => ClientsModule), IspCompanyModule],
  controllers: [GatewaysController, EfiWebhookController, AsaasWebhookController],
  providers: [GatewaysService, EfiService, AsaasService, InternalBillingService, HybridBoletoService],
  exports: [GatewaysService, EfiService, AsaasService, InternalBillingService, HybridBoletoService],
})
export class GatewaysModule {}
