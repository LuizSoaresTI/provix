import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class UpdatePaymentPromiseSettingsDto {
  /** Dias totais, contados do vencimento, que as promessas da fatura podem cobrir. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  promise_max_days: number;

  /** Quantas vezes a mesma fatura pode receber promessa. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  promise_max_per_month: number;
}
