import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { GatewayBillingOptionsDto } from './gateway-billing-options.dto';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

export const GATEWAY_ACCOUNT_TYPES = ['efi', 'asaas', 'sicoob', 'internal', 'lytex'] as const;
export type GatewayAccountType = (typeof GATEWAY_ACCOUNT_TYPES)[number];

export class CreateGatewayAccountDto extends GatewayBillingOptionsDto {
  @IsEnum(GATEWAY_ACCOUNT_TYPES)
  gateway: GatewayAccountType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  apelido: string;

  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  sandbox: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => (value === undefined ? undefined : parseFormBoolean(value)))
  active?: boolean;

  @IsOptional()
  @IsString()
  client_id?: string;

  @IsOptional()
  @IsString()
  client_secret?: string;

  @IsOptional()
  @IsString()
  api_key?: string;

  @IsOptional()
  @IsString()
  pix_key?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  pix_holder_name?: string;

  @IsOptional()
  @IsString()
  cert_password?: string;

  @IsOptional()
  @IsString()
  numero_cooperativa?: string;

  @IsOptional()
  @IsString()
  numero_conta?: string;

  @IsOptional()
  @IsString()
  sicoob_conta_cedente?: string;

  @IsOptional()
  @IsString()
  sicoob_numero_contrato_cobranca?: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  fine_percent?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  daily_interest_percent?: number;
}
