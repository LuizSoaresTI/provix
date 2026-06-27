import { IsBoolean, IsNumber, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { GatewayBillingOptionsDto } from './gateway-billing-options.dto';

export class SaveSicoobConfigDto extends GatewayBillingOptionsDto {
  @IsBoolean()
  @Type(() => Boolean)
  sandbox: boolean;

  @IsString()
  client_id: string;

  @IsOptional()
  @IsString()
  cert_password?: string;

  @IsString()
  numero_cooperativa: string;

  @IsString()
  numero_conta: string;

  @IsString()
  sicoob_conta_cedente: string;

  @IsOptional()
  @IsString()
  sicoob_numero_contrato_cobranca?: string;

  @IsString()
  pix_key: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  fine_percent?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  daily_interest_percent?: number;
}
