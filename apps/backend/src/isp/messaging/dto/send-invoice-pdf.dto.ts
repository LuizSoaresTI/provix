import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

export class SendInvoicePdfDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  invoice_id: number;

  /** Se true, ignora o dedup de 5 minutos e reenvia. */
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => parseFormBoolean(value))
  force?: boolean;
}
