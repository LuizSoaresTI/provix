import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CreateOltDto } from './dto/create-olt.dto';
import { UpdateOltDto } from './dto/update-olt.dto';
import { OltService } from './olt.service';

@Controller('isp/olts')
@UseGuards(JwtAuthGuard)
export class OltController {
  constructor(private readonly oltService: OltService) {}

  @Get()
  findAll(@ProviderSlug() slug: string) {
    return this.oltService.findAll(slug);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.oltService.findOne(slug, id);
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateOltDto) {
    return this.oltService.create(slug, dto);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOltDto,
  ) {
    return this.oltService.update(slug, id, dto);
  }

  @Post(':id/test-connection')
  testConnection(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.oltService.testConnection(slug, id);
  }

  @Post(':id/autofind')
  autofind(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.oltService.getAutofindOnus(slug, id);
  }
}
