import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null ? undefined : value;

const emptyToNumber = ({ value }: { value: unknown }) => {
  if (value === '' || value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isNaN(n) ? undefined : n;
};

export class ApprovePreRegistrationDto {
  @Type(() => Number)
  @IsInt()
  popId: number;

  @Type(() => Number)
  @IsInt()
  nasId: number;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  pppoeUsername: string;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  pppoePassword: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(32)
  macAddress?: string;

  @IsOptional()
  @Transform(emptyToNumber)
  @IsInt()
  paymentAccountId?: number;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(['boleto', 'carne'])
  paymentMethod?: 'boleto' | 'carne';

  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : parseFormBoolean(value)))
  @IsBoolean()
  installAddressSameAsClient?: boolean;

  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(200) installAddressStreet?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(20) installAddressNumber?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) installAddressComplement?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) installAddressNeighborhood?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) installAddressCity?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @Length(2, 2) @Matches(/^[A-Za-z]{2}$/) installAddressState?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(7) installAddressIbgeCode?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsEnum(['urbana', 'rural']) installAddressZone?: 'urbana' | 'rural';
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(9) @Matches(/^\d{5}-?\d{3}$/) installAddressZip?: string;
  @IsOptional() @Transform(emptyToNumber) @IsNumber() @Min(-90) @Max(90) installAddressLat?: number;
  @IsOptional() @Transform(emptyToNumber) @IsNumber() @Min(-180) @Max(180) installAddressLng?: number;
}
