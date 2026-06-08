import { Controller, Get, Post, Param, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { MigrationsService } from './migrations.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
@Controller('super-admin/migrations')
export class MigrationsController {
  constructor(private migrationsService: MigrationsService) {}

  @Get()
  getVersions() {
    return this.migrationsService.getVersions();
  }

  @Get(':version/providers')
  getProviderStatus(@Param('version') version: string) {
    return this.migrationsService.getProviderMigrationStatus(version);
  }

  @Post(':version/release')
  release(@Param('version') version: string, @Request() req: any) {
    const releasedBy = req.user?.email || req.user?.id || 'super_admin';
    return this.migrationsService.releaseVersion(version, releasedBy);
  }

  @Post(':version/apply-all')
  applyAll(@Param('version') version: string) {
    return this.migrationsService.applyVersionToAll(version);
  }
}
