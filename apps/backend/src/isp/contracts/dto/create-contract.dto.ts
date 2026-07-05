import { IsString, IsEnum, IsOptional, IsInt, IsNumber, Min, Max, IsDateString, IsObject, IsBoolean } from 'class-validator';
import { Transform, Type } from 'class-transformer';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null ? undefined : value;

const emptyToNumber = ({ value }: { value: unknown }) => {
  if (value === '' || value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isNaN(n) ? undefined : n;
};

export class CreateContractDto {
  @IsEnum(['residencial', 'residencial_comodato', 'empresarial']) type: string;
  @IsOptional() @Transform(emptyToNumber) @IsInt() popId?: number;
  @IsOptional() @Transform(emptyToNumber) @IsInt() nasId?: number;
  @Transform(emptyToNumber) @IsInt() clientId: number;
  @Transform(emptyToNumber) @IsInt() servicePlanId: number;
  @IsOptional() @IsString() pppoeUsername?: string;
  @IsOptional() @IsString() pppoePassword?: string;
  @IsOptional() @IsString() macAddress?: string;
  @IsNumber() @Min(0) @Transform(emptyToNumber) price: number;
  @IsOptional() @Transform(emptyToUndefined) @IsEnum(['efi', 'asaas', 'internal', 'sicoob']) gateway?: string;
  @IsOptional() @Transform(emptyToNumber) @IsInt() paymentAccountId?: number;
  @IsOptional() @IsString() portador?: string;
  @IsEnum(['boleto', 'carne']) paymentMethod: string;
  @IsOptional() @IsEnum(['boleto', 'carne']) paymentType?: string;
  @IsNumber() @Min(1) @Max(31) @Transform(emptyToNumber) dueDay: number;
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
  @IsOptional() @Transform(emptyToUndefined) @IsString() accessMedium?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() accessTechnology?: string;
}
