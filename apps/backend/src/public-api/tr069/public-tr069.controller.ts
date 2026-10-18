import { Body, Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CpeWifiService } from '../../isp/cpe-managers/cpe-wifi.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';

class PublicWifiDto {
  @IsOptional()
  @IsString()
  @MaxLength(29)
  novo_ssid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(63)
  nova_senha?: string;
}

@ApiTags('TR-069')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({ description: 'Limite de 60 req/min por IP excedido' })
@Controller('v1')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicTr069Controller {
  constructor(private readonly cpeWifiService: CpeWifiService) {}

  @Post('contracts/:contractId/wifi')
  @ApiOperation({
    summary: 'Alterar Wi-Fi do contrato',
    description:
      'Localiza o roteador no GenieACS pelo login PPPoE. A rede 5 GHz recebe o mesmo nome com sufixo -5G e a mesma senha.',
  })
  @ApiParam({ name: 'contractId' })
  setWifi(
    @ApiProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body() body: PublicWifiDto,
  ) {
    return this.cpeWifiService.setWifi(
      slug,
      contractId,
      { ssid: body.novo_ssid, password: body.nova_senha, apply5g: true },
      { userName: 'API publica' },
    );
  }
}
