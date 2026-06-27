import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateAccountsReceivableDto {
  @IsEnum(['equipment_sale', 'service', 'other'])
  type: 'equipment_sale' | 'service' | 'other';

  @IsString()
  @MinLength(2)
  description: string;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  clientId?: number;

  @IsOptional()
  @IsString()
  clientName?: string;

  @IsNumber()
  @Min(0.01)
  @Type(() => Number)
  amount: number;

  @IsDateString()
  dueDate: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
