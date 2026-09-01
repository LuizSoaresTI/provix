import { IsArray, IsBoolean, IsOptional, IsString, Matches } from 'class-validator';
import { PROVIDER_SLUG_RE } from '../../../common/provider-slug';

export class CommitMkauthImportDto {
  @IsString()
  @Matches(PROVIDER_SLUG_RE, { message: 'slug invalido' })
  slug: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  aprovarPlanos?: string[];

  @IsOptional()
  @IsBoolean()
  forcar?: boolean;

  @IsOptional()
  @IsBoolean()
  confirmarDadosManuais?: boolean;
}
