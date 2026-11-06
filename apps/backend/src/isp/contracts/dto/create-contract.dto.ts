import { IsString, IsEnum, IsOptional, IsInt, IsNumber, Min, Max, MinLength, MaxLength, IsDateString, IsObject, IsBoolean, Length, Matches } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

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
  @IsOptional()
  @Transform(({ value }) => {
    if (value === '' || value === null || value === undefined) return undefined;
    return typeof value === 'string' ? value.trim() : value;
  })
  @IsString()
  @MinLength(6, { message: 'Senha da central deve ter no minimo 6 caracteres' })
  @MaxLength(72, { message: 'Senha da central deve ter no maximo 72 caracteres' })
  portalPassword?: string;
  @IsOptional() @IsString() macAddress?: string;
  @IsNumber() @Min(0) @Transform(emptyToNumber) price: number;
  @IsOptional() @Transform(emptyToUndefined) @IsEnum(['efi', 'asaas', 'internal', 'sicoob', 'lytex', 'sicredi']) gateway?: string;
  @IsOptional() @Transform(emptyToNumber) @IsInt() paymentAccountId?: number;
  @IsOptional() @IsString() portador?: string;
  @IsEnum(['boleto', 'carne']) paymentMethod: string;
  @IsOptional() @IsEnum(['boleto', 'carne']) paymentType?: string;
  @IsNumber() @Min(1) @Max(31) @Transform(emptyToNumber) dueDay: number;
  @IsDateString() startDate: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() billingAddress?: string;
  @IsOptional() @IsString() installationAddress?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(200) installAddressStreet?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(20) installAddressNumber?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) installAddressComplement?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) installAddressNeighborhood?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) installAddressCity?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @Length(2, 2) @Matches(/^[A-Za-z]{2}$/) installAddressState?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(7) installAddressIbgeCode?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsEnum(['urbana', 'rural']) installAddressZone?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(9) @Matches(/^\d{5}-?\d{3}$/) installAddressZip?: string;
  @IsOptional() @Transform(emptyToNumber) @IsNumber() @Min(-90) @Max(90) installAddressLat?: number;
  @IsOptional() @Transform(emptyToNumber) @IsNumber() @Min(-180) @Max(180) installAddressLng?: number;
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : parseFormBoolean(value)))
  @IsBoolean()
  installAddressSameAsClient?: boolean;
  @IsOptional() @IsInt() @Type(() => Number) technicianId?: number;
  @IsOptional() @IsString() technicianName?: string;
  @IsOptional() @IsDateString() scheduledAt?: string;
  @IsOptional() @IsString() osNotes?: string;
  @IsOptional() @IsObject() comodato?: { equipmentType: string; brand?: string; model?: string; serialNumber?: string; macAddress?: string; deliveredAt?: string; };
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsBoolean() generateInstallationOccurrence?: boolean;
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : parseFormBoolean(value)))
  @IsBoolean()
  skipAutoBilling?: boolean;
  @IsOptional() @Transform(emptyToUndefined) @IsString() accessMedium?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() accessTechnology?: string;
}
