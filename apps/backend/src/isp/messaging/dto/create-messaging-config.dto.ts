import {
  IsBoolean,
  IsEnum,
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

export const MESSAGING_CHANNELS = ['sms', 'whatsapp'] as const;
export type MessagingChannelInput = (typeof MESSAGING_CHANNELS)[number];

export class CreateMessagingConfigDto {
  @IsOptional()
  @IsEnum(MESSAGING_CHANNELS)
  channel?: MessagingChannelInput;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  driver: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  apelido?: string;

  /** Parametros do driver. http_generic: url, method, set_to, set_msg, set_contrato. rd_nexus: url. */
  @IsObject()
  config: Record<string, any>;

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
  purpose_password_recovery?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  normalize_message?: boolean;
}
