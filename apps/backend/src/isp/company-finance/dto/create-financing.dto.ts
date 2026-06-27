import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateFinancingDto {
  @IsEnum(['vehicle', 'equipment', 'loan'])
  type: 'vehicle' | 'equipment' | 'loan';

  @IsString()
  @MinLength(2)
  description: string;

  @IsNumber()
  @Min(0.01)
  @Type(() => Number)
  totalAmount: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  downPayment: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  interestRate: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  iof: number;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  installmentsCount: number;

  @IsDateString()
  startDate: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
