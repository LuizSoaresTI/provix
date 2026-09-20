import { Controller, Get, Post, Patch, Param, Body, Query, Request, UseGuards } from '@nestjs/common';
import { ServiceOrdersService } from './service-orders.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { getClientIp } from '../../common/client-ip';
import { CreateServiceOrderDto } from './dto/create-service-order.dto';
import { UpdateServiceOrderDto } from './dto/update-service-order.dto';

@Controller('isp/service-orders')
@UseGuards(JwtAuthGuard)
export class ServiceOrdersController {
  constructor(private readonly service: ServiceOrdersService) {}

  @Get()
  findAll(
    @ProviderSlug() slug: string,
    @Request() req: any,
    @Query('clientId') clientId?: string,
    @Query('contractId') contractId?: string,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findAll(
      slug,
      { clientId, contractId, status, type, page: page ? +page : 1, limit: limit ? +limit : 15 },
      req.user,
    );
  }

  @Get('stats')
  getStats(@ProviderSlug() slug: string, @Request() req: any) {
    return this.service.getStats(slug, req.user);
  }

  @Get('client/:clientId')
  findByClient(@ProviderSlug() slug: string, @Param('clientId') clientId: string, @Request() req: any) {
    return this.service.findByClient(slug, clientId, req.user);
  }

  @Get('contract/:contractId')
  findByContract(@ProviderSlug() slug: string, @Param('contractId') contractId: string, @Request() req: any) {
    return this.service.findByContract(slug, contractId, req.user);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id') id: string, @Request() req: any) {
    return this.service.findOne(slug, +id, req.user);
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateServiceOrderDto, @Request() req: any) {
    return this.service.create(slug, dto, req.user?.id, getClientIp(req) || undefined);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id') id: string,
    @Body() dto: UpdateServiceOrderDto,
    @Request() req: any,
  ) {
    return this.service.update(slug, +id, dto, req.user);
  }
}
