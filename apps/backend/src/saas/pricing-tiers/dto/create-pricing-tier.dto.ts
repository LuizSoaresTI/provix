import { IsBoolean, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePricingTierDto {
  @IsString()
  label: string;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  minClients: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  maxClients?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  price?: number | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
