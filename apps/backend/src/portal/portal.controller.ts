import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { PortalAuthService } from './portal-auth.service';
import { PortalClient } from './portal-client.decorator';
import { PortalJwtGuard } from './portal-jwt.guard';
import { PortalService } from './portal.service';

@Controller('portal/:slug')
export class PortalController {
  constructor(
    private portalService: PortalService,
    private portalAuthService: PortalAuthService,
  ) {}

  @Get('info')
  getInfo(@Param('slug') slug: string) {
    return this.portalAuthService.getProviderInfo(slug);
  }

  private assertSlug(slug: string, client: any) {
    if (client?.slug !== slug) {
      throw new UnauthorizedException('Acesso nao autorizado');
    }
  }

  @Get('dashboard')
  @UseGuards(PortalJwtGuard)
  getDashboard(@Param('slug') slug: string, @PortalClient() client: any) {
    this.assertSlug(slug, client);
    return this.portalService.getDashboard(slug, client.sub, client.contract_id);
  }

  @Post('tickets')
  @UseGuards(PortalJwtGuard)
  openTicket(
    @Param('slug') slug: string,
    @PortalClient() client: any,
    @Body('title') title: string,
    @Body('description') description: string,
  ) {
    this.assertSlug(slug, client);
    return this.portalService.openTicket(
      slug,
      client.contract_id,
      title,
      description,
    );
  }

  @Get('contracts')
  @UseGuards(PortalJwtGuard)
  getContracts(@Param('slug') slug: string, @PortalClient() client: any) {
    this.assertSlug(slug, client);
    return this.portalService.getContracts(slug, client.sub);
  }

  @Get('tickets')
  @UseGuards(PortalJwtGuard)
  getTickets(@Param('slug') slug: string, @PortalClient() client: any) {
    this.assertSlug(slug, client);
    return this.portalService.getTickets(slug, client.contract_id);
  }

  @Get('invoices/:invoiceId/payment')
  @UseGuards(PortalJwtGuard)
  getInvoicePayment(
    @Param('slug') slug: string,
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
    @PortalClient() client: any,
  ) {
    this.assertSlug(slug, client);
    return this.portalService.getInvoicePayment(slug, client.sub, invoiceId);
  }

  @Get('invoices/:invoiceId/receipt')
  @UseGuards(PortalJwtGuard)
  getReceipt(
    @Param('slug') slug: string,
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
    @PortalClient() client: any,
  ) {
    this.assertSlug(slug, client);
    return this.portalService.getReceipt(slug, client.contract_id, invoiceId);
  }
}
