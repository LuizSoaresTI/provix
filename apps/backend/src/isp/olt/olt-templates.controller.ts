import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { OltTemplatesService } from './olt-templates.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/olt-templates')
export class OltTemplatesController {
  constructor(private templatesService: OltTemplatesService) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Query('olt_id') oltId?: string) {
    return this.templatesService.findAll(slug, oltId ? parseInt(oltId, 10) : undefined);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.templatesService.findOne(slug, id);
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: Record<string, unknown>) {
    return this.templatesService.create(slug, dto);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.templatesService.update(slug, id, dto);
  }

  @Delete(':id')
  remove(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.templatesService.remove(slug, id);
  }

  @Post(':id/preview')
  preview(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { onu_data: Record<string, unknown>; contract_id: string; configure_wan?: boolean },
  ) {
    return this.templatesService.previewScript(
      slug,
      id,
      body.onu_data,
      body.contract_id,
      body.configure_wan === true,
    );
  }
}
