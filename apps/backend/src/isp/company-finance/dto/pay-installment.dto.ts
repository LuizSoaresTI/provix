import { IsDateString, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class PayInstallmentDto {
  @IsNumber()
  @Min(0.01)
  @Type(() => Number)
  paidAmount: number;

  @IsString()
  paymentMethod: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string;
}
