import { IsOptional, IsString } from 'class-validator';

export class CreateOccurrenceServiceOrderDto {
  @IsString()
  contractId: string;

  @IsString()
  reason: string;

  @IsOptional() @IsString() complaint?: string;
  @IsOptional() @IsString() technicianId?: string;
  @IsOptional() @IsString() scheduledAt?: string;
  @IsOptional() @IsString() vehicle?: string;
  @IsOptional() @IsString() vehicleKm?: string;
}
