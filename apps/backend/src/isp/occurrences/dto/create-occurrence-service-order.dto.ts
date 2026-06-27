import { IsOptional, IsString, IsInt } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateOccurrenceServiceOrderDto {
  @IsInt()
  @Type(() => Number)
  contractId: number;

  @IsString()
  reason: string;

  @IsOptional() @IsString() complaint?: string;
  @IsOptional() @IsInt() @Type(() => Number) technicianId?: number;
  @IsOptional() @IsString() scheduledAt?: string;
  @IsOptional() @IsString() vehicle?: string;
  @IsOptional() @IsString() vehicleKm?: string;
  @IsOptional() equipment?: Array<{
    product_name: string;
    tombamento_code: string;
    serial_number: string | null;
    stock_item_id: number;
  }>;
}
