import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsString, Matches, Min } from 'class-validator';

export class PublicCreatePaymentPromiseDto {
  @ApiProperty({ example: 19 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  invoice_id: number;

  @ApiProperty({ example: '2026-10-20', description: 'Data prometida no formato YYYY-MM-DD' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  promised_date: string;
}
