import { IsString, IsNumber, IsOptional, IsUUID, IsEnum, Min, Max, IsDateString } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateContractDto {
  @IsOptional() @IsUUID() clientId?: string;
  @IsOptional() @IsUUID() servicePlanId?: string;
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number) price?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(31) @Type(() => Number) dueDay?: number;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() pppoeUsername?: string;
  @IsOptional() @IsString() pppoePassword?: string;
  @IsOptional() @IsString() ipAddress?: string;
  @IsOptional() @IsString() macAddress?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsEnum(['inactive', 'active', 'suspended', 'cancelled']) status?: string;
}
