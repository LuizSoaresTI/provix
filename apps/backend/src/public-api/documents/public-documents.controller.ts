import {
  BadRequestException,
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { DocumentsService } from '../../isp/clients/documents/documents.service';
import { ContractsService } from '../../isp/contracts/contracts.service';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { ApiProviderSlug } from '../api-keys/api-provider-slug.decorator';
import { DOCUMENT_SAVED, jsonExample } from '../common/public-api.examples';

@ApiTags('Documentos')
@ApiBearerAuth('api_key')
@ApiUnauthorizedResponse({ description: 'Token de API invalido ou revogado' })
@ApiTooManyRequestsResponse({ description: 'Limite excedido: 1000 req/min por IP, ou 300 req/min para o mesmo IP, a mesma chave e a mesma rota' })
@Controller('v1')
@SkipThrottle({ auth: true })
@UseGuards(ThrottlerGuard, ApiKeyGuard)
export class PublicDocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly contractsService: ContractsService,
  ) {}

  @Post('contracts/:contractId/documentos')
  @ApiOperation({ summary: 'Anexar documento ao cliente do contrato' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        descricao: { type: 'string' },
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiParam({ name: 'contractId' })
  @ApiResponse({ status: 201, description: 'Documento salvo no cliente do contrato.', content: jsonExample(DOCUMENT_SAVED) })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async upload(
    @ApiProviderSlug() providerSlug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
    @Body('descricao') descricao: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const titular = await this.contractsService.findTitularPublic(providerSlug, contractId);
    if (!file) throw new BadRequestException('Arquivo obrigatorio');
    const saved = await this.documentsService.upload(
      providerSlug,
      String(titular.client_id),
      String(contractId),
      descricao || null,
      file,
      undefined,
      'API publica',
    );
    return { id: saved.id, message: saved.message };
  }
}
