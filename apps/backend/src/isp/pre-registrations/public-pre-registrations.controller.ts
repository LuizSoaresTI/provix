import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { SubmitPreRegistrationDto } from './dto/submit-pre-registration.dto';
import { PreRegistrationsService } from './pre-registrations.service';

@Controller('pre-cadastro')
export class PublicPreRegistrationsController {
  constructor(private readonly service: PreRegistrationsService) {}

  @Get(':slug/opcoes')
  options(@Param('slug') slug: string, @Query('city') city?: string) {
    return this.service.options(slug, city);
  }

  @Get(':slug/mapa')
  map(@Param('slug') slug: string, @Query('q') q?: string) {
    return this.service.locate(slug, q);
  }

  @Post(':slug')
  submit(@Param('slug') slug: string, @Body() dto: SubmitPreRegistrationDto) {
    return this.service.submit(slug, dto);
  }
}
