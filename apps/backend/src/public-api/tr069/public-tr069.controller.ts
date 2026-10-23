import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CpeWifiService } from '../../isp/cpe-managers/cpe-wifi.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { ACTION_OK, jsonExample, TR069 } from '../common/public-api.examples';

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
@ApiTooManyRequestsResponse({ description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota' })
@Controller('v1')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicTr069Controller {
  constructor(private readonly cpeWifiService: CpeWifiService) {}

  @Get('contracts/:contractId/tr069')
  @ApiOperation({
    summary: 'Dados do roteador TR-069',
    description:
      'Le o que o GenieACS ja tem do roteador do contrato: fabricante, IP, login PPPoE, DNS, MAC, NAT, sinal optico, VLAN e redes Wi-Fi. Nao devolve senha de PPPoE nem senha de Wi-Fi. Para buscar de novo no equipamento, use a sincronizacao.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 200, description: 'Dados do roteador. Nao devolve senha de PPPoE nem de Wi-Fi.', content: jsonExample(TR069) })
  async show(
    @ApiProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    return publicTr069View(await this.cpeWifiService.status(slug, contractId));
  }

  @Post('contracts/:contractId/tr069/sincronizar')
  @ApiOperation({
    summary: 'Sincronizar roteador TR-069',
    description:
      'Pede ao roteador a leitura atual de PPP, DNS, NAT, sinal, VLAN, MAC e Wi-Fi. Pode levar cerca de 20 segundos. A resposta tem o mesmo formato da consulta.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 201, description: 'Mesmo formato da consulta, apos pedir a leitura ao roteador.', content: jsonExample(TR069) })
  async sync(
    @ApiProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    return publicTr069View(
      await this.cpeWifiService.sync(slug, contractId, { userName: 'API publica' }),
    );
  }

  @Post('contracts/:contractId/tr069/reiniciar')
  @ApiOperation({
    summary: 'Reiniciar roteador TR-069',
    description:
      'Envia reboot pelo GenieACS. O cliente perde a conexao por alguns instantes. Nao reinicia a ONU na OLT.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 201, description: 'Reinicio enviado ao roteador.', content: jsonExample({ ...ACTION_OK, message: 'Reinicio enviado. O roteador volta a responder em alguns instantes.' }) })
  reboot(
    @ApiProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    return this.cpeWifiService.reboot(slug, contractId, { userName: 'API publica' });
  }

  @Post('contracts/:contractId/wifi')
  @ApiOperation({
    summary: 'Alterar Wi-Fi do contrato',
    description:
      'Localiza o roteador no GenieACS pelo login PPPoE. A rede 5 GHz recebe o mesmo nome com sufixo -5G e a mesma senha.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 201, description: 'Wi-Fi atualizado. A senha nao volta na resposta.', content: jsonExample({ ...ACTION_OK, message: 'Wi-Fi atualizado no roteador.' }) })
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

type Tr069StatusView = {
  found?: boolean;
  configured?: boolean;
  message?: string;
  manufacturer?: string | null;
  model?: string | null;
  serial_number?: string | null;
  online?: boolean;
  last_inform?: string | null;
  link?: {
    pppoe_ip?: string | null;
    pppoe_login?: string | null;
    dns?: string | null;
    mac?: string | null;
    nat?: string | null;
    optical_rx_dbm?: number | null;
    optical_tx_dbm?: number | null;
    vlan?: string | null;
  } | null;
  networks?: Array<{ band: string; ssid: string; enabled: boolean | null }>;
};

function publicTr069View(status: Tr069StatusView) {
  const networks = (status.networks || []).map((network) => ({
    band: network.band,
    ssid: network.ssid,
    enabled: network.enabled,
  }));
  if (!status.found) {
    return {
      found: false,
      configured: status.configured === true,
      message: status.message || 'Roteador nao encontrado no GenieACS',
      networks: [],
    };
  }
  const link = status.link || {};
  return {
    found: true,
    manufacturer: status.manufacturer ?? null,
    model: status.model ?? null,
    serial_number: status.serial_number ?? null,
    online: status.online === true,
    last_inform: status.last_inform ?? null,
    pppoe_ip: link.pppoe_ip ?? null,
    pppoe_login: link.pppoe_login ?? null,
    dns: link.dns ?? null,
    mac: link.mac ?? null,
    nat: link.nat ?? null,
    optical_rx_dbm: link.optical_rx_dbm ?? null,
    optical_tx_dbm: link.optical_tx_dbm ?? null,
    vlan: link.vlan ?? null,
    message: status.message || 'Roteador encontrado no GenieACS.',
    networks,
  };
}
