import { IsString, IsOptional, IsEnum, IsBoolean, MinLength } from 'class-validator';

export class UpdateStockLocationDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsEnum(['almoxarifado_central', 'escritorio_local', 'outro'])
  type?: 'almoxarifado_central' | 'escritorio_local' | 'outro';

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
