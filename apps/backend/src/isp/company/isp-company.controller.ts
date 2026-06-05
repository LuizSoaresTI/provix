import {
  Body,
  Controller,
  Get,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { IspCompanyService } from './isp-company.service';
import { SaveCompanySettingsDto } from './dto/save-company-settings.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/company')
export class IspCompanyController {
  constructor(private ispCompanyService: IspCompanyService) {}

  @Get('settings')
  getSettings(@ProviderSlug() slug: string) {
    return this.ispCompanyService.getSettings(slug);
  }

  @Post('settings')
  saveSettings(@ProviderSlug() slug: string, @Body() dto: SaveCompanySettingsDto) {
    return this.ispCompanyService.saveSettings(slug, dto);
  }

  @Post('logo')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } }),
  )
  uploadLogo(@ProviderSlug() slug: string, @UploadedFile() file: Express.Multer.File) {
    return this.ispCompanyService.uploadLogo(slug, file, false);
  }

  @Post('logo-print')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } }),
  )
  uploadLogoPrint(@ProviderSlug() slug: string, @UploadedFile() file: Express.Multer.File) {
    return this.ispCompanyService.uploadLogo(slug, file, true);
  }
}
