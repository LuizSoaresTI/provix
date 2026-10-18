import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

function asBool(value: unknown, fallback: boolean) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === 1 || value === '1' || value === 'true') return true;
  return false;
}

export class SetWifiDto {
  @IsOptional()
  @IsString()
  @MaxLength(29)
  ssid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(63)
  password?: string;

  @IsOptional()
  @Transform(({ value }) => asBool(value, true))
  @IsBoolean()
  apply_5g?: boolean;
}
