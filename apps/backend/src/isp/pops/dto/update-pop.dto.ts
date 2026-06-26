import { IsString, IsOptional, IsNumber, IsBoolean, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdatePopDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsNumber() @Type(() => Number) lat?: number;
  @IsOptional() @IsNumber() @Type(() => Number) lng?: number;
  @IsOptional() @IsBoolean() emiteNfcom?: boolean;
}
