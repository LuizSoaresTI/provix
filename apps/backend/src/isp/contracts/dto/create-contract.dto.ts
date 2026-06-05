import { IsString, IsEnum, IsOptional, IsUUID, IsNumber, Min, Max, IsDateString, IsObject } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateContractDto {
  @IsEnum(['residencial', 'residencial_comodato', 'empresarial']) type: string;
  @IsOptional() @IsString() popId?: string;
  @IsOptional() @IsString() nasId?: string;
  @IsUUID() clientId: string;
  @IsUUID() servicePlanId: string;
  @IsOptional() @IsString() pppoeUsername?: string;
  @IsOptional() @IsString() pppoePassword?: string;
  @IsOptional() @IsString() macAddress?: string;
  @IsNumber() @Min(0) @Type(() => Number) price: number;
  @IsOptional() @IsString() portador?: string;
  @IsEnum(['boleto', 'carne']) paymentMethod: string;
  @IsNumber() @Min(1) @Max(31) @Type(() => Number) dueDay: number;
  @IsDateString() startDate: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() billingAddress?: string;
  @IsOptional() @IsString() installationAddress?: string;
  @IsOptional() @IsString() technicianId?: string;
  @IsOptional() @IsString() technicianName?: string;
  @IsOptional() @IsDateString() scheduledAt?: string;
  @IsOptional() @IsString() osNotes?: string;
  @IsOptional() @IsObject() comodato?: { equipmentType: string; brand?: string; model?: string; serialNumber?: string; macAddress?: string; deliveredAt?: string; };
  @IsOptional() @IsString() notes?: string;
}
