import { IsString, IsNumber, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePlanDto {
  @IsString()
  name: string;

  @IsString()
  slug: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  priceMonthly: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  priceYearly: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  maxClients?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  maxUsers?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  maxConnections?: number;
}
