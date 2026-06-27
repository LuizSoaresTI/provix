import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';

export class StockRemoverContratoDto {
  @IsNumber()
  @Type(() => Number)
  contract_id: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  stock_item_id?: number;

  @IsOptional()
  @IsString()
  tombamento_code?: string;

  @IsOptional()
  @IsBoolean()
  com_defeito?: boolean;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  destination_location_id?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
