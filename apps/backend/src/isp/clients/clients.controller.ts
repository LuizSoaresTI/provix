import { Controller, Get, Post, Patch, Delete, Param, Body, Query, Request, UseGuards, ParseIntPipe } from '@nestjs/common';
import { ClientsService } from './clients.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';

@Controller('isp/clients')
@UseGuards(JwtAuthGuard)
export class ClientsController {
  constructor(private readonly clientsService: ClientsService) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Query('search') search?: string, @Query('status') status?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.clientsService.findAll(slug, { search, status, page: page ? +page : 1, limit: limit ? +limit : 15 });
  }

  @Get('check-cpf')
  checkCpf(@ProviderSlug() slug: string, @Query('cpf') cpf: string) {
    return this.clientsService.checkCpf(slug, cpf);
  }

  @Get('stats')
  getStats(@ProviderSlug() slug: string) {
    return this.clientsService.getStats(slug);
  }

  @Get('technicians')
  getTechnicians(@ProviderSlug() slug: string) {
    return this.clientsService.getTechnicians(slug);
  }

  @Get(':id/can-delete')
  canDelete(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.clientsService.canDelete(slug, id);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.clientsService.findOne(slug, id);
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateClientDto, @Request() req: any) {
    return this.clientsService.create(slug, dto, req.user.id);
  }

  @Patch(':id')
  update(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateClientDto) {
    return this.clientsService.update(slug, id, dto);
  }

  @Delete(':id')
  remove(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.clientsService.remove(slug, id);
  }
}
