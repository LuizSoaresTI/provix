import { IsInt, IsDateString } from 'class-validator';

export class CreatePaymentPromiseDto {
  @IsInt()
  invoice_id: number;

  @IsDateString()
  promised_date: string;
}
