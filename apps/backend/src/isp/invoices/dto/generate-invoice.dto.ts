import { IsInt, IsString, IsOptional, IsNumber, Min, IsDateString } from 'class-validator';
import { Type } from 'class-transformer';

export class GenerateInvoiceDto {
  @IsInt() @Type(() => Number) contractId: number;
  @IsString() referenceMonth: string;
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number) discount?: number;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsNumber() @Min(0.01) @Type(() => Number) amount?: number;
  @IsOptional() @IsDateString() dueDate?: string;
}
