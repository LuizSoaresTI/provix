import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

export class CreateMessagingAlertRuleDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  messaging_config_id: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  description: string;

  /** Negativo = antes do vencimento, positivo = depois. */
  @IsInt()
  @Type(() => Number)
  days_offset: number;

  @IsString()
  @IsNotEmpty()
  message_template: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contract_statuses?: string;

  /** CSV 1-7 (DAYOFWEEK MySQL: 1=domingo..7=sabado). NULL = todos os dias. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  weekdays?: string;

  /** CSV de pop_id. NULL = todos os POPs. */
  @IsOptional()
  @IsString()
  pop_ids?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  attach_boleto?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  active?: boolean;
}
