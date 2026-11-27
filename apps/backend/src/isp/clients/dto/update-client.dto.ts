import { IsString, IsEmail, IsOptional, IsEnum, IsDateString, MinLength, MaxLength, IsNumber, Min, Max } from 'class-validator';
import { Transform } from 'class-transformer';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null ? undefined : value;

const emptyToNumber = ({ value }: { value: unknown }) => {
  if (value === '' || value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isNaN(n) ? undefined : n;
};

export class UpdateClientDto {
  @IsOptional() @IsString() @MinLength(3) name?: string;
  @IsOptional() @IsString() cpfCnpj?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsEnum(['pf', 'pj', 'uso_proprio']) personType?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsEmail() email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() whatsapp?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsDateString() birthDate?: string;
  @IsOptional() @IsString() @MaxLength(30) rg?: string;
  @IsOptional() @IsEnum(['active', 'inactive', 'suspended', 'cancelled']) status?: string;
  @IsOptional() @IsString() addressStreet?: string;
  @IsOptional() @IsString() addressNumber?: string;
  @IsOptional() @IsString() addressComplement?: string;
  @IsOptional() @IsString() addressNeighborhood?: string;
  @IsOptional() @IsString() addressCity?: string;
  @IsOptional() @IsString() addressState?: string;
  @IsOptional() @IsString() addressIbgeCode?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsEnum(['urbana', 'rural']) addressZone?: string;
  @IsOptional() @IsString() addressZip?: string;
  @IsOptional() @Transform(emptyToNumber) @IsNumber() @Min(-90) @Max(90) addressLat?: number;
  @IsOptional() @Transform(emptyToNumber) @IsNumber() @Min(-180) @Max(180) addressLng?: number;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() @MaxLength(20) inscricaoEstadual?: string;
}
