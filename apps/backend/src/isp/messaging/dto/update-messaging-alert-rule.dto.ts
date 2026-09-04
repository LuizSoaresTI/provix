import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

export class UpdateMessagingAlertRuleDto {
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  messaging_config_id?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  description?: string;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  days_offset?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  message_template?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contract_statuses?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  weekdays?: string;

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
