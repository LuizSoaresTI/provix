import { IsString, IsDateString, IsOptional } from 'class-validator';

export class PayInvoiceDto {
  @IsDateString() paidAt: string;
  @IsString() paymentMethod: string;
  @IsOptional() @IsString() notes?: string;
}
