import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null ? undefined : value;

export class SubmitPreRegistrationDto {
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  name: string;

  @IsString()
  @MinLength(11)
  @MaxLength(18)
  cpfCnpj: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(['pf', 'pj', 'uso_proprio'])
  personType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  rg?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  inscricaoEstadual?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEmail()
  @MaxLength(180)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  whatsapp?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString()
  birthDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressStreet?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  addressNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  addressComplement?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  addressNeighborhood?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  addressCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  addressState?: string;

  @IsOptional()
  @IsString()
  @MaxLength(7)
  addressIbgeCode?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(['urbana', 'rural'])
  addressZone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(9)
  addressZip?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  addressLat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  addressLng?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @Type(() => Number)
  @IsInt()
  servicePlanId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  dueDay: number;
}
