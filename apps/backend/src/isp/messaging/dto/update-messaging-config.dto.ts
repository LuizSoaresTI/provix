import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

export class UpdateMessagingConfigDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  apelido?: string;

  @IsOptional()
  @IsObject()
  config?: Record<string, any>;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3600)
  @Type(() => Number)
  interval_seconds?: number;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  active?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  purpose_billing?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  purpose_occurrence?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  normalize_message?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  purpose_password_recovery?: boolean;
}
