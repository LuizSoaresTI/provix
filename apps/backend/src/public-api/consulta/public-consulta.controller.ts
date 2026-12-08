import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { ConsultaService } from '../../isp/consulta/consulta.service';
import { ConsultaQuery } from '../../isp/consulta/consulta.types';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { CONSULTA, jsonExample } from '../common/public-api.examples';

@ApiTags('Consulta')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({
  description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota',
})
@Controller('v1/consulta')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicConsultaController {
  constructor(private readonly consultaService: ConsultaService) {}

  @Get()
  @ApiOperation({
    summary: 'Consultar clientes e contratos',
    description: [
      'A mesma busca da tela Consulta. Os filtros preenchidos valem juntos. Campo vazio e ignorado. Sem nenhum filtro a resposta e 400 e ninguem e listado.',
      'Uma linha por cliente. Contratos de internet que passam no filtro ficam em contracts, do menor id para o maior. Contrato que nao passa fica de fora. Cliente sem contrato nao aparece. Contrato com deleted_at fica de fora.',
      'O provedor vem da API Key. Nao existe parametro de provedor.',
      'Nome e prefixo do nome cadastrado, sem diferenciar maiusculas: MARIA encontra MARIA SILVA DOS SANTOS. SILVA nao encontra.',
      'CPF/CNPJ, contato, endereco, bairro, cidade e complemento aceitam parte do texto. Contato compara os digitos do telefone e do WhatsApp. Endereco, bairro e complemento sao os do cadastro do cliente.',
      'connection=online e sessao atual sem IPv6. connection=online_ipv6 e sessao atual com IPv6. Quem tem IPv6 nao entra em online. connection=offline e sem sessao atual.',
      'status aceita varios valores separados por virgula: inactive, active, suspended, cancelled. Sem status, cancelado entra. Com status, so entram os informados.',
      'service_type aceita internet. Vazio ignora o tipo.',
      'plan_id, pop_id, nas_id, olt_id e payment_account_id sao os IDs internos. O id do POP sai de GET /api/v1/pops. olt_slot e olt_pon so valem quando olt_id vem junto. Slot 0 e valido.',
      'contract_type: residencial, residencial_comodato ou empresarial. unified=sim inclui pai e filhos da cobranca unificada. unified=nao exige contrato que nao e pai nem filho.',
      'created_from e created_to sao a data de cadastro do contrato, formato YYYY-MM-DD, inclusive. So a inicial vale a partir daquele dia. So a final vale ate aquele dia. A inicial nao pode ser maior que a final.',
      'address junta rua, numero, complemento e bairro. city fica separado. Campo sem valor volta "-".',
    ].join(' '),
  })
  @ApiQuery({ name: 'name', required: false, description: 'Prefixo do nome. MARIA encontra nomes que comecam com MARIA.' })
  @ApiQuery({ name: 'cpf_cnpj', required: false, description: 'Parte do CPF ou CNPJ. Pontuacao e ignorada.' })
  @ApiQuery({ name: 'person_type', required: false, enum: ['pf', 'pj', 'uso_proprio'] })
  @ApiQuery({ name: 'contact', required: false, description: 'Parte do telefone ou do WhatsApp.' })
  @ApiQuery({ name: 'address', required: false, description: 'Parte da rua do cadastro do cliente.' })
  @ApiQuery({ name: 'neighborhood', required: false, description: 'Parte do bairro do cadastro.' })
  @ApiQuery({ name: 'city', required: false, description: 'Parte da cidade do cadastro.' })
  @ApiQuery({ name: 'complement', required: false, description: 'Parte do complemento do cadastro.' })
  @ApiQuery({ name: 'connection', required: false, enum: ['offline', 'online', 'online_ipv6'], description: 'online nao inclui quem esta online com IPv6.' })
  @ApiQuery({ name: 'status', required: false, description: 'inactive, active, suspended, cancelled. Varios separados por virgula.' })
  @ApiQuery({ name: 'service_type', required: false, enum: ['internet'] })
  @ApiQuery({ name: 'plan_id', required: false, description: 'ID do plano de servico.' })
  @ApiQuery({ name: 'pop_id', required: false, description: 'ID do POP. Lista em GET /api/v1/pops.' })
  @ApiQuery({ name: 'nas_id', required: false, description: 'ID do NAS.' })
  @ApiQuery({ name: 'olt_id', required: false, description: 'ID da OLT. Obrigatorio para usar olt_slot e olt_pon.' })
  @ApiQuery({ name: 'olt_slot', required: false, description: 'Slot da ONU ativa. Aceita 0. Ignorado sem olt_id.' })
  @ApiQuery({ name: 'olt_pon', required: false, description: 'PON da ONU ativa. Aceita 0. Ignorado sem olt_id.' })
  @ApiQuery({ name: 'payment_account_id', required: false, description: 'ID do portador (conta de gateway).' })
  @ApiQuery({ name: 'contract_type', required: false, enum: ['residencial', 'residencial_comodato', 'empresarial'] })
  @ApiQuery({ name: 'unified', required: false, enum: ['sim', 'nao'], description: 'sim: pai ou filho da cobranca unificada. nao: nem pai nem filho.' })
  @ApiQuery({ name: 'created_from', required: false, example: '2026-10-01', description: 'Cadastro do contrato a partir desta data, YYYY-MM-DD.' })
  @ApiQuery({ name: 'created_to', required: false, example: '2026-10-31', description: 'Cadastro do contrato ate esta data, YYYY-MM-DD.' })
  @ApiResponse({
    status: 200,
    description: 'total_clients, total_contracts e rows. Cada row tem o cliente e o array contracts so com os contratos que passaram no filtro.',
    content: jsonExample(CONSULTA),
  })
  @ApiResponse({
    status: 400,
    description: 'Filtro ausente ou invalido. Mensagens: Informe pelo menos um filtro; Tipo de pessoa invalido; Status de conexao invalido; Status de contrato invalido; Tipo de servico invalido; Plano invalido; POP invalido; NAS invalido; OLT invalida; Slot invalido; PON invalida; Portador invalido; Tipo de contrato invalido; Cobranca unificada invalida; Data inicial invalida; Data final invalida; A data inicial nao pode ser maior que a data final.',
  })
  search(@ApiProviderSlug() providerSlug: string, @Query() query: ConsultaQuery) {
    return this.consultaService.search(providerSlug, query);
  }
}
