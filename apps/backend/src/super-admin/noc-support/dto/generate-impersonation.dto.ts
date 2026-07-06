import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsPositive, IsString, MinLength } from 'class-validator';

export class GenerateImpersonationDto {
  @IsString()
  @IsNotEmpty()
  providerSlug: string;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  clientId: number;

  @IsString()
  @MinLength(10)
  reason: string;
}
