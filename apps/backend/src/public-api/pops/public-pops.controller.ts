import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { PopsService } from '../../isp/pops/pops.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { jsonExample, POPS } from '../common/public-api.examples';

@ApiTags('POPs')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({ description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota' })
@Controller('v1/pops')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicPopsController {
  constructor(private readonly popsService: PopsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar POPs ativos' })
  @ApiResponse({ status: 200, description: 'POPs ativos: id e name.', content: jsonExample(POPS) })
  findAll(@ApiProviderSlug() providerSlug: string) {
    return this.popsService.findAllPublic(providerSlug);
  }
}
