import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { NocSupportService } from './noc-support.service';
import { GenerateImpersonationDto } from './dto/generate-impersonation.dto';
import { GenerateProviderAccessDto } from './dto/generate-provider-access.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
@Controller('super-admin/support')
export class NocSupportController {
  constructor(private readonly nocSupportService: NocSupportService) {}

  @Get('clients/search')
  search(@Query('q') q?: string) {
    return this.nocSupportService.search(q || '');
  }

  @Post('impersonation/generate')
  generateImpersonation(
    @Body() dto: GenerateImpersonationDto,
    @Req() req: Request,
  ) {
    const user = req.user as { id: string; email?: string };
    return this.nocSupportService.generateImpersonation(dto, user, req);
  }

  @Post('provider-access/generate')
  generateProviderAccess(
    @Body() dto: GenerateProviderAccessDto,
    @Req() req: Request,
  ) {
    const user = req.user as { id: string; email?: string };
    return this.nocSupportService.generateProviderAccess(dto, user, req);
  }
}
