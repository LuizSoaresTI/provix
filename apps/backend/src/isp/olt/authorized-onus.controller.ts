import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import {
  AuthorizedOnusService,
  UpdateAuthorizedOnuData,
} from './authorized-onus.service';

@Controller('isp/authorized-onus')
@UseGuards(JwtAuthGuard)
export class AuthorizedOnusController {
  constructor(private readonly authorizedOnusService: AuthorizedOnusService) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Query('olt_id') oltId?: string) {
    return this.authorizedOnusService.findAll(
      slug,
      oltId ? parseInt(oltId, 10) : undefined,
    );
  }

  @Get(':id/report')
  getReport(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.authorizedOnusService.getReport(slug, id);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.authorizedOnusService.findOne(slug, id);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() data: UpdateAuthorizedOnuData,
  ) {
    return this.authorizedOnusService.update(slug, id, data);
  }

  @Delete(':id')
  remove(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.authorizedOnusService.remove(slug, id);
  }
}
