import { IsDateString, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class ReceiveAccountDto {
  @IsNumber()
  @Min(0.01)
  @Type(() => Number)
  receivedAmount: number;

  @IsString()
  paymentMethod: string;

  @IsOptional()
  @IsDateString()
  receivedAt?: string;
}
