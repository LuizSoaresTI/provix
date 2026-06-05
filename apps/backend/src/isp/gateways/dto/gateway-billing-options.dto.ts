import { IsBoolean, IsIn, IsNumber, IsOptional } from 'class-validator';
import { Transform, Type } from 'class-transformer';

const toBool = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === 1 || value === '1';

export class GatewayBillingOptionsDto {
  @IsOptional()
  @IsBoolean()
  @Transform(toBool)
  auto_boleto?: boolean;

  @IsOptional()
  @IsNumber()
  @IsIn([6, 12])
  @Type(() => Number)
  auto_boleto_months?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  block_days_after_due?: number;
}
