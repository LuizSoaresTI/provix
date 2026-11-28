import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { ApprovePreRegistrationDto } from './dto/approve-pre-registration.dto';
import { RejectPreRegistrationDto } from './dto/reject-pre-registration.dto';
import { SubmitPreRegistrationDto } from './dto/submit-pre-registration.dto';
import { PreRegistrationsService } from './pre-registrations.service';

@Controller('isp/pre-registrations')
@UseGuards(JwtAuthGuard)
export class PreRegistrationsController {
  constructor(private readonly service: PreRegistrationsService) {}

  @Get()
  findAll(
    @ProviderSlug() slug: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findAll(slug, {
      search,
      status,
      page: page ? +page : 1,
      limit: limit ? +limit : 15,
    });
  }

  @Get('opcoes')
  options(@ProviderSlug() slug: string, @Query('city') city?: string) {
    return this.service.options(slug, city);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(slug, id);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SubmitPreRegistrationDto,
  ) {
    return this.service.update(slug, id, dto);
  }

  @Post(':id/approve')
  approve(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ApprovePreRegistrationDto,
    @Request() req: any,
  ) {
    return this.service.approve(slug, id, dto, req.user?.id, req.user?.name);
  }

  @Post(':id/reject')
  reject(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectPreRegistrationDto,
    @Request() req: any,
  ) {
    return this.service.reject(slug, id, dto, req.user?.id);
  }
}
