import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CpeManagersService } from './cpe-managers.service';
import { CpeManagerDto, TestCpeManagerDto } from './dto/cpe-manager.dto';

@Controller('isp/cpe-managers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class CpeManagersController {
  constructor(private readonly cpeManagersService: CpeManagersService) {}

  @Get()
  findAll(@ProviderSlug() slug: string) {
    return this.cpeManagersService.findAll(slug);
  }

  @Post('test')
  test(@Body() dto: TestCpeManagerDto) {
    return this.cpeManagersService.testConnection(dto.url, dto.token, true);
  }

  @Get(':id')
  async findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return (await this.cpeManagersService.findOne(slug, id)).view;
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CpeManagerDto) {
    return this.cpeManagersService.create(slug, dto);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CpeManagerDto,
  ) {
    return this.cpeManagersService.update(slug, id, dto);
  }

  @Delete(':id')
  remove(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.cpeManagersService.remove(slug, id);
  }

  @Post(':id/test')
  testSaved(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { token?: string },
  ) {
    return this.cpeManagersService.testSaved(slug, id, body?.token);
  }
}
