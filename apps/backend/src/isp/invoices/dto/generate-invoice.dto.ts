import { IsUUID, IsString, IsOptional, IsNumber, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class GenerateInvoiceDto {
  @IsUUID() contractId: string;
  @IsString() referenceMonth: string;
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number) discount?: number;
  @IsOptional() @IsString() notes?: string;
}
