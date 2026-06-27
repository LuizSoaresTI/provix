import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateOccurrenceServiceOrderDto {
  @IsOptional() @IsString() reason?: string;
  @IsOptional() @IsString() complaint?: string;
  @IsOptional() @IsString() technicianId?: string;
  @IsOptional() @IsString() scheduledAt?: string;
  @IsOptional() @IsString() vehicle?: string;
  @IsOptional() @IsString() vehicleKm?: string;
  @IsOptional() @IsString() entryTime?: string;
  @IsOptional() @IsString() exitTime?: string;
  @IsOptional() @IsString() techObservation?: string;
  @IsOptional() @IsString() clientObservation?: string;
  @IsOptional() servicesDone?: Record<string, boolean>;
  @IsOptional() equipment?: any[];
  @IsOptional() @IsEnum(['open', 'in_progress', 'closed']) status?: string;
  @IsOptional() @IsNumber() @Type(() => Number) completionLatitude?: number;
  @IsOptional() @IsNumber() @Type(() => Number) completionLongitude?: number;
}
