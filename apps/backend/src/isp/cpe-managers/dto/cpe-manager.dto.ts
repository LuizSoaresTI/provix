import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CPE_VENDOR } from '../cpe-manager.constants';

const PATH_PATTERN = /^[A-Za-z0-9._]{3,220}$/;

function asBool(value: unknown): boolean {
  if (value === true || value === 1 || value === '1' || value === 'true') return true;
  return false;
}

export class CpeManagerDto {
  @ApiProperty({ example: 'genieacs' })
  @IsIn([CPE_VENDOR])
  vendor: typeof CPE_VENDOR;

  @ApiProperty({ example: 'GenieACS' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  description: string;

  @ApiProperty({ example: 'http://127.0.0.1:7557' })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  @MaxLength(500)
  url: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  token?: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @IsString({ each: true })
  @Matches(PATH_PATTERN, { each: true })
  username_paths: string[];

  @Transform(({ value }) => asBool(value))
  @IsBoolean()
  debug: boolean;

  @Transform(({ value }) => asBool(value))
  @IsBoolean()
  show_wifi_password: boolean;

  @Transform(({ value }) => asBool(value))
  @IsBoolean()
  portal_enabled: boolean;

  @Transform(({ value }) => asBool(value))
  @IsBoolean()
  portal_wifi: boolean;

  @Transform(({ value }) => asBool(value))
  @IsBoolean()
  portal_dns: boolean;

  @Transform(({ value }) => asBool(value))
  @IsBoolean()
  portal_ping: boolean;

  @Transform(({ value }) => asBool(value))
  @IsBoolean()
  portal_speedtest: boolean;

  @Transform(({ value }) => asBool(value))
  @IsBoolean()
  filter_by_pop: boolean;

  @Transform(({ value }) => asBool(value))
  @IsBoolean()
  is_active: boolean;

  @ApiPropertyOptional({ type: [Number] })
  @IsArray()
  @ArrayMaxSize(200)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  pop_ids: number[];
}

export class TestCpeManagerDto {
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  @MaxLength(500)
  url: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  token?: string;
}
