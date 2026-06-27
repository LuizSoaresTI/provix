import { IsString, IsOptional, IsEnum, MinLength } from 'class-validator';

export class CreateStockLocationDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsOptional()
  @IsEnum(['almoxarifado_central', 'escritorio_local', 'outro'])
  type?: 'almoxarifado_central' | 'escritorio_local' | 'outro';

  @IsOptional()
  @IsString()
  city?: string;
}
