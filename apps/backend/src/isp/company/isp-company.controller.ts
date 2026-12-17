import { MAX_LOGO_BYTES } from './company-logo';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Request,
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
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_LOGO_BYTES } }))
  uploadLogo(@ProviderSlug() slug: string, @UploadedFile() file: Express.Multer.File) {
    return this.ispCompanyService.uploadLogo(slug, file, 'logo');
  }

  @Post('logo-print')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_LOGO_BYTES } }))
  uploadLogoPrint(@ProviderSlug() slug: string, @UploadedFile() file: Express.Multer.File) {
    return this.ispCompanyService.uploadLogo(slug, file, 'logo-print');
  }

  @Post('logo-collapsed')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_LOGO_BYTES } }))
  uploadLogoCollapsed(@ProviderSlug() slug: string, @UploadedFile() file: Express.Multer.File) {
    return this.ispCompanyService.uploadLogo(slug, file, 'logo-collapsed');
  }

  @Post('signature-certificate')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } }),
  )
  uploadSignatureCertificate(
    @ProviderSlug() slug: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('password') password: string,
    @Request() req: { user?: { role?: string } },
  ) {
    this.assertCompanyAdmin(req.user);
    return this.ispCompanyService.saveSignatureCertificate(slug, file, password);
  }

  @Post('signature-module')
  setSignatureModule(
    @ProviderSlug() slug: string,
    @Body() body: { enabled?: boolean },
    @Request() req: { user?: { role?: string } },
  ) {
    this.assertCompanyAdmin(req.user);
    return this.ispCompanyService.setSignatureModule(slug, body?.enabled === true);
  }

  private assertCompanyAdmin(user?: { role?: string }) {
    if (user?.role !== 'admin') {
      throw new ForbiddenException('Somente o administrador pode alterar o certificado A1.');
    }
  }
}
