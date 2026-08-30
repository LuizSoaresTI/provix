import {
  BadRequestException,
  Controller,
  Get,
  Patch,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  InternalServerErrorException,
} from '@nestjs/common';
import { ClientsService } from '../../isp/clients/clients.service';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { ApiKeyContext } from '../common/api-key-context.decorator';
import { ApiKeyContext as ApiKeyContextType } from '../api-keys/api-keys.service';
import { sanitizeClientDetail } from '../common/public-api.mapper';
import { PublicCreateClientDto } from './dto/public-create-client.dto';
import { PublicUpdateClientDto } from './dto/public-update-client.dto';
import { toCreateClientDto, toUpdateClientDto } from './public-clients.mapper';

@Controller('v1/clients')
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicClientsController {
  constructor(private readonly clientsService: ClientsService) {}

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

  @Get()
  async findAll(
    @ApiProviderSlug() providerSlug: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('person_type') personType?: string,
  ) {
    try {
      const pagination = this.parsePagination(page, limit);

      if (personType && personType !== 'pf' && personType !== 'pj') {
        throw new BadRequestException('Parametro person_type invalido — use pf ou pj');
      }

      if (
        status &&
        !['active', 'inactive', 'suspended', 'cancelled'].includes(status)
      ) {
        throw new BadRequestException('Parametro status invalido');
      }

      return await this.clientsService.findAllPublic(providerSlug, {
        search,
        status,
        personType,
        page: pagination.page,
        limit: pagination.limit,
      });
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new InternalServerErrorException('Erro ao listar clientes');
    }
  }

  @Get(':id')
  async findOne(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
  ) {
    try {
      const client = await this.clientsService.findOnePublic(providerSlug, id);
      return sanitizeClientDetail(client);
    } catch (error) {
      throw error;
    }
  }

  @Post()
  async create(
    @ApiProviderSlug() providerSlug: string,
    @ApiKeyContext() apiKey: ApiKeyContextType,
    @Body() dto: PublicCreateClientDto,
  ) {
    try {
      const createdBy = `api:${apiKey.keyId}`;
      const created = await this.clientsService.create(
        providerSlug,
        toCreateClientDto(dto),
        createdBy,
      );
      const client = await this.clientsService.findOnePublic(providerSlug, created.id);
      return sanitizeClientDetail(client);
    } catch (error) {
      throw error;
    }
  }

  @Patch(':id')
  async update(
    @ApiProviderSlug() providerSlug: string,
    @Param('id') id: string,
    @Body() dto: PublicUpdateClientDto,
  ) {
    try {
      await this.clientsService.update(
        providerSlug,
        id as unknown as number,
        toUpdateClientDto(dto),
      );
      const client = await this.clientsService.findOnePublic(providerSlug, id);
      return sanitizeClientDetail(client);
    } catch (error) {
      throw error;
    }
  }
}
