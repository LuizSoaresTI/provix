import { IsBoolean, IsNumber, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class GatewayBillingOptionsDto {
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  auto_boleto?: boolean;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  auto_boleto_months?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  block_days_after_due?: number;
}
