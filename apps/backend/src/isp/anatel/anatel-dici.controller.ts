import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { AnatelDiciService } from './anatel-dici.service';
import { GenerateDiciDto } from './dto/generate-dici.dto';

@UseGuards(JwtAuthGuard)
@Controller('anatel/dici')
export class AnatelDiciController {
  constructor(private anatelDiciService: AnatelDiciService) {}

  @Get('pendencias')
  getPendencias(@ProviderSlug() slug: string) {
    return this.anatelDiciService.getPendencias(slug);
  }

  @Post('gerar')
  gerarArquivo(@ProviderSlug() slug: string, @Body() dto: GenerateDiciDto) {
    return this.anatelDiciService.gerarArquivo(slug, dto.year, dto.month);
  }
}
