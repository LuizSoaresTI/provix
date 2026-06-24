import {
  IsString,
  IsOptional,
  IsBoolean,
  IsNumber,
  MinLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateStockProductDto {
  @IsOptional()
  @IsString()
  internal_code?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  barcode?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  manufacturer?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  unit_cost?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  unit_price?: number;

  @IsOptional()
  @IsString()
  unit_of_measure?: string;

  @IsOptional()
  @IsBoolean()
  tracks_serial?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  min_stock_alert?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  default_location_id?: number | null;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
