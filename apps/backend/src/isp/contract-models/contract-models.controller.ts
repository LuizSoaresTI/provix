import { Controller, Get, Post, Patch, Param, Body, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { ContractModelsService } from './contract-models.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CreateContractModelDto } from './dto/create-contract-model.dto';
import { UpdateContractModelDto } from './dto/update-contract-model.dto';

@Controller('isp/contract-models')
@UseGuards(JwtAuthGuard)
export class ContractModelsController {
  constructor(private readonly service: ContractModelsService) {}

  @Get()
  findAll(@ProviderSlug() slug: string) { return this.service.findAll(slug); }

  @Get('generate-pdf/:contractId')
  async generatePdf(@ProviderSlug() slug: string, @Param('contractId') contractId: string, @Res() res: Response) {
    const pdfBuffer = await this.service.generatePdf(slug, contractId);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="contrato-${contractId.slice(0, 8)}.pdf"`,
      'Content-Length': pdfBuffer.length,
    });
    res.end(pdfBuffer);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.findOne(slug, id); }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateContractModelDto) { return this.service.create(slug, dto); }

  @Patch(':id')
  update(@ProviderSlug() slug: string, @Param('id') id: string, @Body() dto: UpdateContractModelDto) { return this.service.update(slug, id, dto); }

  @Patch(':id/toggle')
  toggle(@ProviderSlug() slug: string, @Param('id') id: string) { return this.service.toggleStatus(slug, id); }
}
