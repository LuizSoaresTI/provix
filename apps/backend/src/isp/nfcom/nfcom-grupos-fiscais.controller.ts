import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { NfcomGruposFiscaisService } from './nfcom-grupos-fiscais.service';
import {
  CreateGrupoFiscalDto,
  UpdateGrupoFiscalDto,
  VincularGrupoFiscalPlanoDto,
  VincularGrupoFiscalContratoDto,
} from './dto/grupo-fiscal.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/nfcom/grupos-fiscais')
export class NfcomGruposFiscaisController {
  constructor(private readonly service: NfcomGruposFiscaisService) {}

  @Get()
  findAll(@ProviderSlug() slug: string) {
    return this.service.findAll(slug);
  }

  @Get('resolver/:contratoId')
  resolver(
    @ProviderSlug() slug: string,
    @Param('contratoId', ParseIntPipe) contratoId: number,
  ) {
    return this.service.resolverGrupoFiscal(slug, contratoId);
  }

  @Patch('plano/:planoId/vincular')
  vincularPlano(
    @ProviderSlug() slug: string,
    @Param('planoId', ParseIntPipe) planoId: number,
    @Body() dto: VincularGrupoFiscalPlanoDto,
  ) {
    return this.service.vincularPlano(slug, planoId, dto.grupo_fiscal_id);
  }

  @Patch('contrato/:contratoId/vincular')
  vincularContrato(
    @ProviderSlug() slug: string,
    @Param('contratoId', ParseIntPipe) contratoId: number,
    @Body() dto: VincularGrupoFiscalContratoDto,
  ) {
    return this.service.vincularContrato(slug, contratoId, dto.grupo_fiscal_id ?? null);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(slug, id);
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateGrupoFiscalDto) {
    return this.service.create(slug, dto);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGrupoFiscalDto,
  ) {
    return this.service.update(slug, id, dto);
  }

  @Delete(':id')
  remove(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.remove(slug, id);
  }
}
