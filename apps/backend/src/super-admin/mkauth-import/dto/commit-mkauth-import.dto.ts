import { IsArray, IsBoolean, IsOptional, IsString } from 'class-validator';

export class CommitMkauthImportDto {
  @IsString()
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
