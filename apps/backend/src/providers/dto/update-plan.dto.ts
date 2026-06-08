import { IsString, IsNumber, IsOptional, IsBoolean, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdatePlanDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  priceMonthly?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  priceYearly?: number;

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

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
