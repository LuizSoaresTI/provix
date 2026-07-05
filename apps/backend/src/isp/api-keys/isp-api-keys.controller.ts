import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { ApiKeysService } from '../../public-api/api-keys/api-keys.service';

@Controller('isp/api-keys')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class IspApiKeysController {
  constructor(
    private readonly apiKeysService: ApiKeysService,
    private readonly configService: ConfigService,
  ) {}

  @Post()
  generate(
    @ProviderSlug() providerSlug: string,
    @Body('name') name: string,
    @Request() req: any,
  ) {
    if (this.configService.get<string>('PUBLIC_API_MODULE_ENABLED', 'false') !== 'true') {
      throw new ForbiddenException(
        'Modulo de API Publica ainda em finalizacao — criacao de chaves temporariamente bloqueada',
      );
    }
    const createdBy = String(req.user?.id || req.user?.email || 'sistema');
    return this.apiKeysService.generate(req.user?.providerId, providerSlug, name, createdBy);
  }

  @Get()
  list(@ProviderSlug() providerSlug: string) {
    return this.apiKeysService.list(providerSlug);
  }

  @Delete(':id')
  revoke(
    @ProviderSlug() providerSlug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.apiKeysService.revoke(id, providerSlug);
  }
}
