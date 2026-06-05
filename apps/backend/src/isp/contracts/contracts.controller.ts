import { Controller, Get, Post, Patch, Param, Body, Query, Request, UseGuards } from '@nestjs/common';
import { ContractsService } from './contracts.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { getClientIp } from '../../common/client-ip';
import { CreateContractDto } from './dto/create-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';

@Controller('isp/contracts')
@UseGuards(JwtAuthGuard)
export class ContractsController {
  constructor(private readonly service: ContractsService) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Query('clientId') clientId?: string, @Query('status') status?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.service.findAll(slug, { clientId, status, page: page ? +page : 1, limit: limit ? +limit : 15 });
  }

  @Get('client/:clientId')
  findByClient(@ProviderSlug() slug: string, @Param('clientId') clientId: string) {
    return this.service.findByClient(slug, clientId);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.findOne(slug, id); }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateContractDto) { return this.service.create(slug, dto); }

  @Patch(':id')
  update(@ProviderSlug() slug: string, @Param('id') id: string, @Body() dto: UpdateContractDto, @Request() req: any) {
    return this.service.update(slug, id, dto, { userId: req.user?.id, ipAddress: getClientIp(req) || undefined });
  }

  @Patch(':id/status')
  updateStatus(@ProviderSlug() slug: string, @Param('id') id: string, @Body('status') status: string, @Request() req: any) {
    return this.service.updateStatus(slug, id, status, { userId: req.user?.id, ipAddress: getClientIp(req) || undefined });
  }
}
