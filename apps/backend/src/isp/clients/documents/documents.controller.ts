import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../../common/decorators/provider-slug.decorator';
import { getClientIp } from '../../../common/client-ip';
import { DocumentsService } from './documents.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/clients/:clientId/documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Param('clientId') clientId: string) {
    return this.documentsService.findAll(slug, clientId);
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  upload(
    @ProviderSlug() slug: string,
    @Param('clientId') clientId: string,
    @Body('contract_id') contractId: string,
    @Body('description') description: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req: any,
  ) {
    return this.documentsService.upload(
      slug,
      clientId,
      contractId || null,
      description || null,
      file,
      req.user?.id,
      undefined,
      getClientIp(req) || undefined,
    );
  }

  @Delete(':id')
  remove(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.documentsService.remove(slug, id);
  }
}
