import {
  BadRequestException,
  Body,
  Controller,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { MkauthImportService } from './mkauth-import.service';
import { CommitMkauthImportDto } from './dto/commit-mkauth-import.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
@Controller('super-admin/mkauth-import')
export class MkauthImportController {
  constructor(private readonly service: MkauthImportService) {}

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 100 * 1024 * 1024 },
    }),
  )
  upload(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Arquivo .maz obrigatorio');
    return this.service.uploadMaz(file);
  }

  @Post(':importId/preview')
  preview(@Param('importId') importId: string, @Query('slug') slug: string) {
    if (!slug?.trim()) {
      throw new BadRequestException('Query slug obrigatoria');
    }
    return this.service.preview(importId, slug.trim());
  }

  @Post(':importId/commit')
  commit(@Param('importId') importId: string, @Body() dto: CommitMkauthImportDto) {
    return this.service.commit(importId, dto);
  }
}
