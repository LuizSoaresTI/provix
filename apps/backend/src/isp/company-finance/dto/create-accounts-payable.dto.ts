import { IsDateString, IsInt, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateAccountsPayableDto {
  @IsInt()
  @Type(() => Number)
  categoryId: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  subtypeId?: number;

  @IsString()
  @MinLength(2)
  description: string;

  @IsOptional()
  @IsString()
  supplier?: string;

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
