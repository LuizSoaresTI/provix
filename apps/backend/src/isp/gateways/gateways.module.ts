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
import { LytexService } from './lytex/lytex.service';
import { LytexWebhookController } from './lytex/lytex-webhook.controller';
import { SicrediService } from './sicredi/sicredi.service';
import { SicrediSettlementService } from './sicredi/sicredi-settlement.service';
import { SicrediWebhookController } from './sicredi/sicredi-webhook.controller';
import { InternalBillingService } from './internal/internal-billing.service';
import { HybridBoletoService } from './internal/hybrid-boleto.service';
import { HybridBoletoPdfService } from './internal/hybrid-boleto-pdf.service';
import { IspCompanyModule } from '../company/isp-company.module';
import { ClientsModule } from '../clients/clients.module';
import { SharedPdfModule } from '../../shared/pdf/shared-pdf.module';

@Module({
  imports: [forwardRef(() => ClientsModule), IspCompanyModule, SharedPdfModule],
  controllers: [GatewaysController, EfiWebhookController, AsaasWebhookController, SicoobWebhookController, LytexWebhookController, SicrediWebhookController],
  providers: [GatewaysService, GatewayAccountsService, EfiService, AsaasService, SicoobService, LytexService, SicrediService, SicrediSettlementService, InternalBillingService, HybridBoletoService, HybridBoletoPdfService],
  exports: [GatewaysService, GatewayAccountsService, EfiService, AsaasService, SicoobService, LytexService, SicrediService, SicrediSettlementService, InternalBillingService, HybridBoletoService, HybridBoletoPdfService],
})
export class GatewaysModule {}
