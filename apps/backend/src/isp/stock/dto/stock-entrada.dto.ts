import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class StockEntradaDto {
  @IsNumber()
  @Type(() => Number)
  product_id: number;

  @IsEnum(['entrada_compra', 'entrada_correcao'])
  movement_type: 'entrada_compra' | 'entrada_correcao';

  @IsNumber()
  @Type(() => Number)
  location_id: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Type(() => Number)
  quantity?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  serial_numbers?: string[];

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsDateString()
  occurred_at?: string;
}
