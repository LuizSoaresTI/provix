import { IsUUID, IsString, IsNumber, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class GenerateSaasInvoiceDto {
  @IsUUID() providerId: string;
  @IsString() referenceMonth: string;
  @IsNumber() @Min(0) @Type(() => Number) amount: number;
  @IsString() dueDate: string;
  @IsOptional() @IsString() notes?: string;
}
