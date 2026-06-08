import { IsString, IsEnum, IsOptional, IsInt, IsNumber, Min, Max, IsDateString, IsObject, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateContractDto {
  @IsEnum(['residencial', 'residencial_comodato', 'empresarial']) type: string;
  @IsOptional() @IsInt() @Type(() => Number) popId?: number;
  @IsOptional() @IsInt() @Type(() => Number) nasId?: number;
  @IsInt() @Type(() => Number) clientId: number;
  @IsInt() @Type(() => Number) servicePlanId: number;
  @IsOptional() @IsString() pppoeUsername?: string;
  @IsOptional() @IsString() pppoePassword?: string;
  @IsOptional() @IsString() macAddress?: string;
  @IsNumber() @Min(0) @Type(() => Number) price: number;
  @IsOptional() @IsEnum(['efi', 'asaas', 'internal']) gateway?: string;
  @IsOptional() @IsString() portador?: string;
  @IsEnum(['boleto', 'carne']) paymentMethod: string;
  @IsOptional() @IsEnum(['boleto', 'carne']) paymentType?: string;
  @IsNumber() @Min(1) @Max(31) @Type(() => Number) dueDay: number;
  @IsDateString() startDate: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() billingAddress?: string;
  @IsOptional() @IsString() installationAddress?: string;
  @IsOptional() @IsInt() @Type(() => Number) technicianId?: number;
  @IsOptional() @IsString() technicianName?: string;
  @IsOptional() @IsDateString() scheduledAt?: string;
  @IsOptional() @IsString() osNotes?: string;
  @IsOptional() @IsObject() comodato?: { equipmentType: string; brand?: string; model?: string; serialNumber?: string; macAddress?: string; deliveredAt?: string; };
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsBoolean() generateInstallationOccurrence?: boolean;
}
