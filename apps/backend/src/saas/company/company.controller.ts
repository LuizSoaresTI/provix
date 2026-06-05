import { Controller, Get, Patch, Body, Request, UseGuards } from '@nestjs/common';
import { CompanyService } from './company.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Controller('company')
@UseGuards(JwtAuthGuard)
export class CompanyController {
  constructor(private readonly service: CompanyService) {}

  @Get()
  get(@Request() req: any) {
    return this.service.getCompanyData(req.user.providerId);
  }

  @Patch()
  update(@Request() req: any, @Body() dto: UpdateCompanyDto) {
    return this.service.updateCompanyData(req.user.providerId, dto);
  }
}
