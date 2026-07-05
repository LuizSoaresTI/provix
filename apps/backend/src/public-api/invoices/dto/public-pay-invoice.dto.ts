import { IsString, IsDateString, IsOptional } from 'class-validator';

export class PublicPayInvoiceDto {
  @IsDateString()
  paid_at: string;

  @IsString()
  payment_method: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
