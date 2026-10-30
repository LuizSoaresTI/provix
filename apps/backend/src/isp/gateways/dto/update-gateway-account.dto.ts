import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { GatewayBillingOptionsDto } from './gateway-billing-options.dto';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

export class UpdateGatewayAccountDto extends GatewayBillingOptionsDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  apelido?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  sandbox?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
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

  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : value))
  @IsString()
  @IsNotEmpty()
  x_api_key?: string;

  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : value))
  @IsString()
  @IsNotEmpty()
  codigo_acesso?: string;

  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : value))
  @IsString()
  @Matches(/^\d{4}$/)
  sicredi_cooperativa?: string;

  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : value))
  @IsString()
  @Matches(/^\d{2}$/)
  sicredi_posto?: string;

  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : value))
  @IsString()
  @Matches(/^\d{5}$/)
  sicredi_codigo_beneficiario?: string;

  @IsOptional()
  @IsIn(['HIBRIDO', 'NORMAL'])
  sicredi_tipo_cobranca?: 'HIBRIDO' | 'NORMAL';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  qr_validade_apos_vencimento_dias?: number;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : parseFormBoolean(value)))
  reabrir_fatura_estorno?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : parseFormBoolean(value)))
  migracao_boletos_habilitada?: boolean;
}
