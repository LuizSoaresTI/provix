import { IsString, IsNumber, IsOptional, IsInt, IsEnum, Min, Max, IsDateString, IsBoolean, MaxLength, Length, Matches } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null ? undefined : value;

const emptyToNumber = ({ value }: { value: unknown }) => {
  if (value === '' || value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isNaN(n) ? undefined : n;
};

export class UpdateContractDto {
  @IsOptional() @IsInt() @Type(() => Number) clientId?: number;
  @IsOptional()
  @IsEnum(['residencial', 'residencial_comodato', 'empresarial'])
  type?: string;
  @IsOptional() @IsInt() @Type(() => Number) servicePlanId?: number;
  @IsOptional() @IsInt() @Type(() => Number) popId?: number;
  @IsOptional() @IsInt() @Type(() => Number) nasId?: number;
  @IsOptional() @IsEnum(['efi', 'asaas', 'internal', 'sicoob', 'lytex', 'sicredi']) gateway?: string;
  @IsOptional() @IsInt() @Type(() => Number) paymentAccountId?: number;
  @IsOptional() @IsEnum(['boleto', 'carne']) paymentType?: string;
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number) price?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(31) @Type(() => Number) dueDay?: number;
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString()
  startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() pppoeUsername?: string;
  @IsOptional() @IsString() pppoePassword?: string;
  @IsOptional() @IsString() ipAddress?: string;
  /** String vazia limpa o MAC; null/undefined nao altera quando omitido apos transform. */
  @IsOptional() @IsString() macAddress?: string | null;
  @IsOptional() @IsString() notes?: string;
  @IsOptional()
  @IsEnum(['ont_huawei', 'router_mikrotik', 'router_tplink', 'router_other'])
  deviceType?: string;
  @IsOptional() @IsInt() @Min(1) @Max(65535) @Type(() => Number) deviceAccessPort?: number;
  @IsOptional() @IsEnum(['inactive', 'active', 'suspended', 'cancelled']) status?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() accessMedium?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() accessTechnology?: string;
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
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : parseFormBoolean(value)))
  @IsBoolean()
  skipAutoBilling?: boolean;
}
