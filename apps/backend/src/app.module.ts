import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import { getUploadsDir } from './common/paths';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ProvidersModule } from './providers/providers.module';
import { ClientsModule } from './isp/clients/clients.module';
import { ConsultaModule } from './isp/consulta/consulta.module';
import { PreRegistrationsModule } from './isp/pre-registrations/pre-registrations.module';
import { ServicePlansModule } from './isp/service-plans/service-plans.module';
import { ContractsModule } from './isp/contracts/contracts.module';
import { ContractSignaturesModule } from './isp/contract-signatures/contract-signatures.module';
import { InvoicesModule } from './isp/invoices/invoices.module';
import { IspStatsModule } from './isp/isp-stats/isp-stats.module';
import { SaasInvoicesModule } from './saas/saas-invoices/saas-invoices.module';
import { SaasInternalBillingModule } from './saas/internal-billing/saas-internal-billing.module';
import { SaasPricingTiersModule } from './saas/pricing-tiers/saas-pricing-tiers.module';
import { PopsModule } from './isp/pops/pops.module';
import { NasModule } from './isp/nas/nas.module';
import { ContractModelsModule } from './isp/contract-models/contract-models.module';
import { CompanyModule } from './saas/company/company.module';
import { ServiceOrdersModule } from './isp/service-orders/service-orders.module';
import { GatewaysModule } from './isp/gateways/gateways.module';
import { IspUsersModule } from './isp/users/users.module';
import { PppoeModule } from './isp/pppoe/pppoe.module';
import { OccurrencesModule } from './isp/occurrences/occurrences.module';
import { SchedulerModule } from './isp/scheduler/scheduler.module';
import { IspCompanyModule } from './isp/company/isp-company.module';
import { MigrationsModule } from './super-admin/migrations/migrations.module';
import { MkauthImportModule } from './super-admin/mkauth-import/mkauth-import.module';
import { NocSupportModule } from './super-admin/noc-support/noc-support.module';
import { OltModule } from './isp/olt/olt.module';
import { PortalModule } from './portal/portal.module';
import { ReportsModule } from './isp/reports/reports.module';
import { FinancialModule } from './isp/financial/financial.module';
import { CompanyFinanceModule } from './isp/company-finance/company-finance.module';
import { AccessLogsModule } from './isp/access-logs/access-logs.module';
import { PaymentPromisesModule } from './isp/payment-promises/payment-promises.module';
import { MessagingModule } from './isp/messaging/messaging.module';
import { NfcomModule } from './isp/nfcom/nfcom.module';
import { VpnModule } from './vpn/vpn.module';
import { AnatelModule } from './isp/anatel/anatel.module';
import { StockModule } from './isp/stock/stock.module';
import { ComodatoModule } from './isp/comodato/comodato.module';
import { HealthModule } from './health/health.module';
import { PublicApiModule } from './public-api/public-api.module';
import { IspApiKeysModule } from './isp/api-keys/isp-api-keys.module';
import { GeocodingModule } from './geocoding/geocoding.module';
import { CpeManagersModule } from './isp/cpe-managers/cpe-managers.module';
import { NetworkMaintenancesModule } from './isp/network-maintenances/network-maintenances.module';
import { UppercaseTextInterceptor } from './common/uppercase-text.interceptor';
import { StorageModule } from './common/storage/storage.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    StorageModule,
    ScheduleModule.forRoot(),
    ServeStaticModule.forRoot({
      rootPath: getUploadsDir(),
      serveRoot: '/uploads',
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        host: config.get('DB_HOST'),
        port: +config.get<string>('DB_PORT'),
        username: config.get('DB_USER'),
        password: config.get('DB_PASS'),
        database: config.get('DB_NAME'),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        synchronize: false,
        charset: 'utf8mb4',
        timezone: 'local',
      }),
      inject: [ConfigService],
    }),
    AuthModule,
    UsersModule,
    ProvidersModule,
    ClientsModule,
    ConsultaModule,
    PreRegistrationsModule,
    ServicePlansModule,
    ContractsModule,
    ContractSignaturesModule,
    IspStatsModule,
    InvoicesModule,
    SaasInvoicesModule,
    SaasInternalBillingModule,
    SaasPricingTiersModule,
    PopsModule,
    NasModule,
    ServiceOrdersModule,
    ContractModelsModule,
    CompanyModule,
    GatewaysModule,
    IspUsersModule,
    PppoeModule,
    OccurrencesModule,
    SchedulerModule,
    IspCompanyModule,
    MigrationsModule,
    MkauthImportModule,
    NocSupportModule,
    OltModule,
    PortalModule,
    ReportsModule,
    FinancialModule,
    CompanyFinanceModule,
    AccessLogsModule,
    PaymentPromisesModule,
    MessagingModule,
    NfcomModule,
    VpnModule,
    AnatelModule,
    StockModule,
    ComodatoModule,
    HealthModule,
    PublicApiModule,
    IspApiKeysModule,
    GeocodingModule,
    CpeManagersModule,
    NetworkMaintenancesModule,
  ],
  providers: [{ provide: APP_INTERCEPTOR, useClass: UppercaseTextInterceptor }],
})
export class AppModule {}
