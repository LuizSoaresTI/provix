import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Body,
  Query,
  Request,
  UseGuards,
  ParseIntPipe,
  BadRequestException,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { ContractsService } from './contracts.service';
import { PortalService } from '../../portal/portal.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard, RequirePermission } from '../../auth/permissions.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { getClientIp } from '../../common/client-ip';
import { CreateContractDto } from './dto/create-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { SetFixedIpDto } from './dto/set-fixed-ip.dto';
import { SetUnifiedBillingDto } from './dto/set-unified-billing.dto';
import { CarneService } from '../financial/carne.service';
import { CarnePdfService } from '../financial/carne-pdf.service';
import { ContractStockService } from '../stock/contract-stock.service';

@Controller('isp/contracts')
@UseGuards(JwtAuthGuard)
export class ContractsController {
  constructor(
    private readonly service: ContractsService,
    private readonly portalService: PortalService,
    private readonly carneService: CarneService,
    private readonly carnePdfService: CarnePdfService,
    private readonly contractStockService: ContractStockService,
  ) {}

  @Get()
  findAll(
    @ProviderSlug() slug: string,
    @Query('clientId') clientId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findAll(slug, {
      clientId,
      status,
      search,
      page: page ? +page : 1,
      limit: limit ? +limit : 15,
    });
  }

  @Get('check-pppoe')
  checkPppoe(
    @ProviderSlug() slug: string,
    @Query('username') username?: string,
    @Query('excludeContractId') excludeContractId?: string,
  ) {
    const exclude = excludeContractId != null && excludeContractId !== ''
      ? Number(excludeContractId)
      : undefined;
    return this.service.checkPppoeUsername(
      slug,
      username,
      exclude != null && Number.isFinite(exclude) ? exclude : undefined,
    );
  }

  @Get('client/:clientId')
  findByClient(@ProviderSlug() slug: string, @Param('clientId', ParseIntPipe) clientId: number) {
    return this.service.findByClient(slug, clientId);
  }

  @Put('client/:clientId/cobranca-unificada')
  setUnifiedBilling(
    @ProviderSlug() slug: string,
    @Param('clientId', ParseIntPipe) clientId: number,
    @Body() dto: SetUnifiedBillingDto,
    @Request() req: any,
  ) {
    return this.service.setUnifiedBilling(slug, clientId, dto, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Get(':contractId/carne/preview')
  previewCarne(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Query('months') months?: string,
  ) {
    return this.carneService.previewCarne(slug, contractId, parseInt(months || '6', 10) || 6);
  }

  @Post(':contractId/carne/generate')
  generateCarne(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body('months') months: number,
  ) {
    return this.carneService.generateCarne(slug, contractId, months || 6);
  }

  @Get(':contractId/carne/print')
  getCarnePrintData(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    return this.carneService.getCarnePrintData(slug, contractId);
  }

  @Get(':contractId/carne-pdf')
  async getCarnePdf(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Query('part') part: string | undefined,
    @Res() res: Response,
  ) {
    const resolved = part === 'cover' ? 'cover' : 'carne';
    const { buffer, filename } = await this.carnePdfService.generatePdf(
      slug,
      contractId,
      resolved,
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Get(':contractId/change-plan/preview')
  getChangePlanPreview(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Query('new_plan_id', ParseIntPipe) newPlanId: number,
  ) {
    return this.service.getChangePlanPreview(slug, contractId, newPlanId);
  }

  @Post(':contractId/change-plan')
  changePlan(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body('new_plan_id') newPlanId: number,
    @Body('cancel_pending_invoices') cancelPendingInvoices: boolean,
    @Request() req: any,
  ) {
    if (!newPlanId) {
      throw new BadRequestException('new_plan_id e obrigatorio');
    }
    return this.service.changePlan(slug, contractId, newPlanId, !!cancelPendingInvoices, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Get(':id/estoque')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('stock', 'view')
  findContractStock(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.contractStockService.findByContract(slug, id);
  }

  @Get(':id')
  async findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    const contract = await this.service.findOne(slug, id);
    const login = String(contract?.pppoe_username || '').trim();
    const password = String(contract?.pppoe_password || '').trim();
    contract.pppoe_completo = login.length > 0 && password.length > 0;
    return contract;
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateContractDto, @Request() req: any) {
    return this.service.create(slug, dto, req.user?.id);
  }

  @Patch(':id/fixed-ip')
  setFixedIp(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetFixedIpDto,
    @Request() req: any,
  ) {
    return this.service.setFixedIp(slug, id, dto.ip_address ?? null, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Patch(':id')
  update(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateContractDto, @Request() req: any) {
    return this.service.update(slug, id, dto, { userId: req.user?.id, ipAddress: getClientIp(req) || undefined });
  }

  @Patch(':id/status')
  updateStatus(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number, @Body('status') status: string, @Request() req: any) {
    return this.service.updateStatus(slug, id, status, { userId: req.user?.id, ipAddress: getClientIp(req) || undefined });
  }

  @Get(':id/open-invoices')
  openInvoices(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.listOpenInvoices(slug, id);
  }

  @Delete(':id')
  remove(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body('reason') reason: string,
    @Request() req: any,
  ) {
    return this.service.remove(slug, id, reason, {
      userId: req.user?.id,
      userName: req.user?.name,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Post(':id/sync-mikrotik')
  syncMikrotik(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.syncMikrotik(slug, id);
  }

  @Post(':id/reactivate')
  restoreCancelled(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Request() req: any,
  ) {
    return this.service.restoreCancelledContract(slug, id, {
      userId: req.user?.id,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Patch(':id/pppoe-credentials')
  updatePppoeCredentials(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body('pppoe_username') username: string | undefined,
    @Body('pppoe_password') password: string | undefined,
    @Request() req: any,
  ) {
    return this.service.updatePppoeCredentials(slug, id, username, password, {
      userId: req.user?.id,
      ipAddress: getClientIp(req) || undefined,
    });
  }

  @Post(':id/portal-password')
  setPortalPassword(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body('password') password: string,
  ) {
    const normalized = typeof password === 'string' ? password.trim() : '';
    if (normalized.length < 6) {
      throw new BadRequestException('Senha deve ter no minimo 6 caracteres');
    }
    return this.portalService.setPortalPassword(slug, id, normalized);
  }
}
