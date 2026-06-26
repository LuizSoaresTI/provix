import { IsString, IsEnum, IsOptional, IsNumber, IsBoolean, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateNasDto {
  @IsOptional() @IsString() popId?: string;
  @IsString() @MinLength(2) name: string;
  @IsEnum(['mikrotik_api', 'mikrotik_radius', 'huawei', 'cisco', 'juniper']) type: string;
  @IsString() host: string;
  @IsOptional() @IsNumber() @Type(() => Number) port?: number;
  @IsOptional() @IsString() username?: string;
  @IsOptional() @IsString() password?: string;
  @IsOptional() @IsString() radiusSecret?: string;
  @IsOptional() @IsNumber() @Type(() => Number) radiusPort?: number;
  @IsOptional() @IsString() blockingProfile?: string;
  @IsOptional() @IsString() blockingPool?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsBoolean() emiteNfcom?: boolean;
}
