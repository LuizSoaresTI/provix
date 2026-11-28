import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  InternalServerErrorException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { PreRegistrationsService } from '../../isp/pre-registrations/pre-registrations.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { ApiKeyContext } from '../common/api-key-context.decorator';
import { ApiKeyContext as ApiKeyContextType } from '../api-keys/api-keys.service';
import {
  PRE_CADASTRO_APPROVED,
  PRE_CADASTRO_CREATED,
  PRE_CADASTRO_DETAIL,
  PRE_CADASTRO_LIST,
  PRE_CADASTRO_OPCOES_ATENDIDA,
  PRE_CADASTRO_OPCOES_FORA,
  jsonExample,
} from '../common/public-api.examples';
import { PublicApprovePreRegistrationDto } from './dto/public-approve-pre-registration.dto';
import { PublicRejectPreRegistrationDto } from './dto/public-reject-pre-registration.dto';
import { PublicSubmitPreRegistrationDto } from './dto/public-submit-pre-registration.dto';
import {
  toApprovePreRegistrationDto,
  toRejectPreRegistrationDto,
  toSubmitPreRegistrationDto,
} from './public-pre-registrations.mapper';

const STATUSES = ['pending', 'approved', 'rejected'] as const;

@ApiTags('Pre-cadastro')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({
  description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota',
})
@Controller('v1/pre-cadastro')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicPreCadastroController {
  constructor(private readonly service: PreRegistrationsService) {}

  private fail(error: unknown, fallback: string): never {
    if (error instanceof HttpException) throw error;
    throw new InternalServerErrorException(fallback);
  }

  private parsePagination(page?: string, limit?: string) {
    const parsedPage = page ? parseInt(page, 10) : 1;
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new BadRequestException('Parametro page invalido');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
      throw new BadRequestException('Parametro limit invalido');
    }
    if (parsedLimit > 100) {
      throw new BadRequestException('Parametro limit nao pode ser maior que 100');
    }
    return { page: parsedPage, limit: parsedLimit };
  }

  private presentOptions(result: {
    served: boolean;
    city: string;
    message: string | null;
    plans: Array<Record<string, unknown>>;
    dueDays: number[];
  }) {
    return {
      served: result.served,
      city: result.city,
      message: result.message,
      due_days: result.dueDays,
      plans: (result.plans || []).map((plan) => ({
        id: Number(plan.id),
        name: plan.name,
        download_mbps: Number(plan.download_mbps),
        upload_mbps: Number(plan.upload_mbps),
        price: plan.price,
      })),
    };
  }

  private presentCreated(result: {
    id: number;
    status: string;
    username: string;
    portalPassword: string;
    centralPath: string;
  }) {
    return {
      id: result.id,
      status: result.status,
      username: result.username,
      portal_password: result.portalPassword,
      central_path: result.centralPath,
    };
  }

  @Get('opcoes')
  @ApiOperation({
    summary: 'Planos, vencimentos e cobertura da cidade',
    description:
      'Sem city, devolve due_days e plans vazio. Com city, compara o nome com a cidade de cada POP, ignorando maiusculas e acentos. Se nenhum POP atende, served fica false e message e "Infelizmente não atendemos a {cidade}." Se atende, plans traz os planos ativos daqueles POPs: id, name, download_mbps, upload_mbps e price. Um plano sem POP vinculado aparece em todas as cidades atendidas. O pagamento do envio e sempre carne; a troca para boleto acontece na aprovacao.',
  })
  @ApiQuery({ name: 'city', required: false, description: 'Cidade digitada pelo cliente', example: 'Joao Camara' })
  @ApiResponse({ status: 200, description: 'Cidade atendida.', content: jsonExample(PRE_CADASTRO_OPCOES_ATENDIDA) })
  @ApiResponse({ status: 200, description: 'Cidade fora da cobertura.', content: jsonExample(PRE_CADASTRO_OPCOES_FORA) })
  async options(@ApiProviderSlug() providerSlug: string, @Query('city') city?: string) {
    try {
      const result = await this.service.options(providerSlug, city);
      return this.presentOptions(result);
    } catch (error) {
      this.fail(error, 'Erro ao consultar as opcoes do pre-cadastro');
    }
  }

  @Get()
  @ApiOperation({
    summary: 'Listar pre-cadastros',
    description:
      'Envelope { data, total, page, limit, totalPages }. Cada item traz id, name, cpf_cnpj, phone, whatsapp, email, address_city, address_state, status, client_id e created_at. Sem status, devolve pendentes, aprovados e recusados.',
  })
  @ApiQuery({ name: 'search', required: false, description: 'Nome, CPF/CNPJ, telefone, WhatsApp ou e-mail' })
  @ApiQuery({ name: 'status', required: false, enum: STATUSES })
  @ApiQuery({ name: 'page', required: false, description: 'Default 1' })
  @ApiQuery({ name: 'limit', required: false, description: 'Default 20, max 100' })
  @ApiResponse({ status: 200, description: 'Lista paginada.', content: jsonExample(PRE_CADASTRO_LIST) })
  async findAll(
    @ApiProviderSlug() providerSlug: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      const pagination = this.parsePagination(page, limit);
      if (status && !(STATUSES as readonly string[]).includes(status)) {
        throw new BadRequestException('Parametro status invalido — use pending, approved ou rejected');
      }
      return await this.service.findAll(providerSlug, {
        search,
        status,
        page: pagination.page,
        limit: pagination.limit,
      });
    } catch (error) {
      this.fail(error, 'Erro ao listar pre-cadastros');
    }
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Buscar pre-cadastro por ID',
    description:
      'Ficha completa: dados pessoais, endereco, plano, vencimento, payment_method, portal_password, status, motivo da recusa, cliente, contrato e quem analisou. A senha da central so autentica depois da aprovacao. O usuario da central e o cpf_cnpj.',
  })
  @ApiParam({ name: 'id', description: 'ID do pre-cadastro' })
  @ApiResponse({ status: 200, description: 'Ficha completa.', content: jsonExample(PRE_CADASTRO_DETAIL) })
  @ApiResponse({ status: 404, description: 'Pre-cadastro nao encontrado' })
  async findOne(
    @ApiProviderSlug() providerSlug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    try {
      return await this.service.findOne(providerSlug, id);
    } catch (error) {
      this.fail(error, 'Erro ao buscar pre-cadastro');
    }
  }

  @Post()
  @ApiOperation({
    summary: 'Enviar pre-cadastro',
    description:
      'Cria a ficha pendente. Exige nome, CPF/CNPJ, rua, cidade, CEP, plano e vencimento. A cidade precisa ser atendida por um POP e o plano precisa existir nessa cidade. O vencimento precisa estar em due_days. O pagamento nasce como carne. A senha da central e gerada com 6 numeros. A resposta devolve username (CPF/CNPJ formatado), portal_password e central_path. A URL da central e a origem do provedor mais central_path, por exemplo https://app.provixisp.com.br/bflink/central/login. A senha ainda nao entra na central: isso acontece na aprovacao.',
  })
  @ApiResponse({ status: 201, description: 'Ficha criada.', content: jsonExample(PRE_CADASTRO_CREATED) })
  @ApiResponse({ status: 400, description: 'Campo invalido, cidade fora da cobertura, plano indisponivel ou vencimento nao permitido' })
  @ApiResponse({ status: 409, description: 'CPF/CNPJ ja cadastrado ou ja existe ficha pendente com este documento' })
  async create(
    @ApiProviderSlug() providerSlug: string,
    @Body() dto: PublicSubmitPreRegistrationDto,
  ) {
    try {
      const created = await this.service.submit(providerSlug, toSubmitPreRegistrationDto(dto));
      return this.presentCreated(created);
    } catch (error) {
      this.fail(error, 'Erro ao enviar pre-cadastro');
    }
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corrigir pre-cadastro pendente',
    description:
      'Substitui os dados da ficha. O corpo e o mesmo do envio, com todos os campos obrigatorios. So funciona enquanto status for pending. Nao gera outra senha da central. Recusa cidade fora da cobertura, plano indisponivel na cidade e vencimento fora da lista do provedor.',
  })
  @ApiParam({ name: 'id', description: 'ID do pre-cadastro' })
  @ApiResponse({ status: 200, description: 'Ficha atualizada. Mesmo formato do GET por ID.', content: jsonExample(PRE_CADASTRO_DETAIL) })
  @ApiResponse({ status: 400, description: 'Ficha ja analisada, ou dados invalidos' })
  @ApiResponse({ status: 404, description: 'Pre-cadastro nao encontrado' })
  @ApiResponse({ status: 409, description: 'CPF/CNPJ ja cadastrado ou ja existe outra ficha pendente com este documento' })
  async update(
    @ApiProviderSlug() providerSlug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PublicSubmitPreRegistrationDto,
  ) {
    try {
      return await this.service.update(providerSlug, id, toSubmitPreRegistrationDto(dto));
    } catch (error) {
      this.fail(error, 'Erro ao corrigir pre-cadastro');
    }
  }

  @Post(':id/aprovar')
  @ApiOperation({
    summary: 'Aprovar e criar cliente e contrato',
    description:
      'So aprova ficha pending que ja tenha plano e vencimento. O POP tem de atender a cidade da ficha, o NAS tem de pertencer a esse POP e o plano tem de estar disponivel nesse POP. Cria o cliente e um contrato residencial, inativo, com o preco do plano, vencimento da ficha e inicio hoje no horario de Fortaleza. A senha da central gravada na ficha e a que entra no contrato. O usuario da central continua sendo o CPF/CNPJ. payment_method omitido fica carne. install_address_same_as_client omitido usa o endereco da ficha; se for false, install_address_street e obrigatorio. Tambem abre a ordem de servico de instalacao. Se o contrato falhar, o cliente criado e cancelado para a aprovacao poder ser tentada de novo. A resposta traz client_id e contract_id.',
  })
  @ApiParam({ name: 'id', description: 'ID do pre-cadastro' })
  @ApiResponse({ status: 201, description: 'Cliente e contrato criados.', content: jsonExample(PRE_CADASTRO_APPROVED) })
  @ApiResponse({ status: 400, description: 'Ficha ja analisada, POP, NAS, plano ou endereco de instalacao invalidos' })
  @ApiResponse({ status: 404, description: 'Pre-cadastro nao encontrado' })
  @ApiResponse({ status: 409, description: 'CPF/CNPJ ja pertence a um cliente' })
  async approve(
    @ApiProviderSlug() providerSlug: string,
    @ApiKeyContext() apiKey: ApiKeyContextType,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PublicApprovePreRegistrationDto,
  ) {
    try {
      return await this.service.approve(
        providerSlug,
        id,
        toApprovePreRegistrationDto(dto),
        null,
        apiKey.keyName || `api:${apiKey.keyId}`,
      );
    } catch (error) {
      this.fail(error, 'Erro ao aprovar pre-cadastro');
    }
  }

  @Post(':id/recusar')
  @ApiOperation({
    summary: 'Recusar pre-cadastro',
    description: 'Marca a ficha pending como rejected. Nao cria cliente nem contrato. O motivo e opcional e fica em rejection_reason. A resposta e a ficha completa.',
  })
  @ApiParam({ name: 'id', description: 'ID do pre-cadastro' })
  @ApiResponse({ status: 201, description: 'Ficha recusada. Mesmo formato do GET por ID, com status rejected.', content: jsonExample({ ...PRE_CADASTRO_DETAIL, status: 'rejected', rejection_reason: 'Documento ilegivel' }) })
  @ApiResponse({ status: 400, description: 'Ficha ja analisada' })
  @ApiResponse({ status: 404, description: 'Pre-cadastro nao encontrado' })
  async reject(
    @ApiProviderSlug() providerSlug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PublicRejectPreRegistrationDto,
  ) {
    try {
      return await this.service.reject(providerSlug, id, toRejectPreRegistrationDto(dto), null);
    } catch (error) {
      this.fail(error, 'Erro ao recusar pre-cadastro');
    }
  }
}
