import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiPropertyOptional,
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
import { ACTION_OK, jsonExample, TR069, WIFI_BODY, WIFI_QUEUED, WIFI_UPDATED } from '../common/public-api.examples';

class PublicWifiDto {
  @ApiPropertyOptional({
    description:
      'Novo nome (SSID) da rede 2,4 GHz. A rede 5 GHz recebe o mesmo nome com sufixo -5G. Opcional quando nova_senha e enviada. De 1 a 29 caracteres.',
    example: 'Casa',
    minLength: 1,
    maxLength: 29,
  })
  @IsOptional()
  @IsString()
  @MaxLength(29)
  novo_ssid?: string;

  @ApiPropertyOptional({
    description:
      'Nova senha do Wi-Fi. Vale para a rede 2,4 GHz e para a 5 GHz. Opcional quando novo_ssid e enviado. De 8 a 63 caracteres. A senha nao volta na resposta.',
    example: 'senha1234',
    minLength: 8,
    maxLength: 63,
  })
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
      'Le o que o GenieACS ja tem do roteador do contrato: fabricante, IP, login PPPoE, DNS, MAC, NAT, sinal optico, VLAN e redes Wi-Fi. Cada rede traz password. O valor e a senha gravada em claro no GenieACS, o que acontece depois que a senha e alterada por aqui. Se o roteador ainda nao devolveu a senha, password vem null. Nao devolve senha de PPPoE. Para buscar de novo no equipamento, use a sincronizacao.',
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 200, description: 'Dados do roteador. Cada rede traz password com a senha gravada no GenieACS, ou null quando esse valor ainda nao existe. Nao devolve senha de PPPoE.', content: jsonExample(TR069) })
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
      'Troca o nome (SSID) e/ou a senha do Wi-Fi no roteador do contrato. O roteador e localizado no GenieACS pelo login PPPoE. Envie JSON com novo_ssid, nova_senha ou os dois. Pelo menos um e obrigatorio. A rede 2,4 GHz recebe o nome enviado. A rede 5 GHz recebe a mesma senha e o nome com sufixo -5G (Casa vira Casa-5G). Se o nome ja terminar em -5G, a rede 5 GHz usa o mesmo texto. A senha nao volta na resposta.',
  })
  @ApiParam({
    name: 'contractId',
    description: 'ID do contrato. O roteador e o do login PPPoE deste contrato.',
    example: 40,
    schema: { type: 'integer' },
  })
  @ApiBody({
    type: PublicWifiDto,
    description: 'Informe novo_ssid, nova_senha ou os dois. Pelo menos um e obrigatorio.',
    examples: {
      nomeESenha: {
        summary: 'Nome e senha',
        description: 'A rede 2,4 GHz fica Casa. A 5 GHz fica Casa-5G. As duas usam a mesma senha.',
        value: WIFI_BODY,
      },
      somenteNome: {
        summary: 'Somente o nome',
        description: 'A senha atual do roteador permanece.',
        value: { novo_ssid: 'Casa' },
      },
      somenteSenha: {
        summary: 'Somente a senha',
        description: 'O nome atual do roteador permanece. A nova senha vale para 2,4 GHz e 5 GHz.',
        value: { nova_senha: 'senha1234' },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'GenieACS aceitou a troca. A senha nao volta na resposta. Se o roteador nao responder na hora, a alteracao fica na fila.',
    content: {
      'application/json': {
        examples: {
          aplicado: { summary: 'Aplicado no roteador', value: WIFI_UPDATED },
          fila: { summary: 'Ficou na fila do GenieACS', value: WIFI_QUEUED },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Corpo invalido, contrato sem PPPoE, roteador ausente no GenieACS ou o GenieACS nao confirmou a troca.',
    content: {
      'application/json': {
        examples: {
          semCampo: {
            summary: 'Sem nome e sem senha',
            value: { statusCode: 400, message: 'Informe o nome ou a senha da rede', error: 'Bad Request' },
          },
          senhaCurta: {
            summary: 'Senha fora do tamanho',
            value: { statusCode: 400, message: 'A senha da rede deve ter de 8 a 63 caracteres', error: 'Bad Request' },
          },
          nomeLongo: {
            summary: 'Nome longo demais',
            value: { statusCode: 400, message: 'O nome da rede deve ter no maximo 29 caracteres', error: 'Bad Request' },
          },
          semRoteador: {
            summary: 'Roteador nao encontrado',
            value: {
              statusCode: 400,
              message: 'Roteador nao encontrado no GenieACS para este login PPPoE',
              error: 'Bad Request',
            },
          },
        },
      },
    },
  })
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
  networks?: Array<{ band: string; ssid: string; enabled: boolean | null; password?: string | null }>;
};

function publicTr069View(status: Tr069StatusView) {
  const networks = (status.networks || []).map((network) => {
    const item: { band: string; ssid: string; enabled: boolean | null; password: string | null } = {
      band: network.band,
      ssid: network.ssid,
      enabled: network.enabled,
      password: null,
    };
    const password = typeof network.password === 'string' ? network.password.trim() : '';
    item.password = password || null;
    return item;
  });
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
