import { IsString, IsNumber, IsOptional, IsBoolean, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateServicePlanDto {
  @IsOptional() @IsString() @MinLength(3) name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number) downloadMbps?: number;
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number) uploadMbps?: number;
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number) price?: number;
  @IsOptional() @IsBoolean() @Type(() => Boolean) promoEnabled?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number) promoPrice?: number;
  @IsOptional() @IsNumber() @Min(1) @Type(() => Number) promoMonths?: number;
  @IsOptional() @IsString() mikrotikProfile?: string;
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number) earlyPaymentDiscount?: number;
}
