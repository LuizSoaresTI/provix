import { IsString, IsNumber, IsOptional, IsInt, IsEnum, Min, Max, IsDateString } from 'class-validator';
import { Transform, Type } from 'class-transformer';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null ? undefined : value;

export class UpdateContractDto {
  @IsOptional() @IsInt() @Type(() => Number) clientId?: number;
  @IsOptional()
  @IsEnum(['residencial', 'residencial_comodato', 'empresarial'])
  type?: string;
  @IsOptional() @IsInt() @Type(() => Number) servicePlanId?: number;
  @IsOptional() @IsInt() @Type(() => Number) popId?: number;
  @IsOptional() @IsInt() @Type(() => Number) nasId?: number;
  @IsOptional() @IsEnum(['efi', 'asaas', 'internal', 'sicoob']) gateway?: string;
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
}
