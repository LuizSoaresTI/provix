import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

export class SaveBillingSettingsDto {
  /** Percentual de multa por atraso (ex.: 2 = 2%) */
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  fine_percentage: number;

  /** Juros diario por atraso em % (ex.: 0.033 = 0,033% ao dia) */
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10)
  interest_daily: number;

  /** Se true, o cron diario nao suspende contratos no sabado/domingo. */
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined ? undefined : parseFormBoolean(value),
  )
  @IsBoolean()
  skip_weekend_blocking?: boolean;
}
