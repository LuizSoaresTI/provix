import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdatePermissionsDto } from './dto/update-permissions.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get()
  findAll(@ProviderSlug() slug: string) {
    return this.usersService.findAll(slug);
  }

  @Get('technicians')
  findTechnicians(@ProviderSlug() slug: string) {
    return this.usersService.findTechnicians(slug);
  }

  @Get('options')
  findOptions(@ProviderSlug() slug: string) {
    return this.usersService.findActiveOptions(slug);
  }

  @Get(':id/permissions')
  getPermissions(@ProviderSlug() slug: string, @Param('id') id: string) {
    return this.usersService.getEffectivePermissions(slug, id);
  }

  @Get(':id')
  findOne(@ProviderSlug() slug: string, @Param('id') id: string) {
    return this.usersService.findOne(slug, id);
  }

  @Post()
  create(@ProviderSlug() slug: string, @Body() dto: CreateUserDto) {
    return this.usersService.create(slug, dto);
  }

  @Patch(':id')
  update(
    @ProviderSlug() slug: string,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(slug, id, dto);
  }

  @Patch(':id/permissions')
  updatePermissions(
    @ProviderSlug() slug: string,
    @Param('id') id: string,
    @Body() dto: UpdatePermissionsDto,
  ) {
    return this.usersService.updatePermissions(slug, id, dto.permissions ?? null);
  }

  @Patch(':id/toggle')
  toggleActive(@ProviderSlug() slug: string, @Param('id') id: string) {
    return this.usersService.toggleActive(slug, id);
  }
}
