import { IsString, IsEnum, IsOptional, IsNumber, IsBoolean, MinLength, IsArray, IsInt } from 'class-validator';
import { Type, Transform } from 'class-transformer';

export class UpdateNasDto {
  @IsOptional() @IsString() popId?: string;
  @IsOptional()
  @IsArray()
  @Transform(({ value }) => (Array.isArray(value) ? value.map((v) => Number(v)) : value))
  @IsInt({ each: true })
  popIds?: number[];
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsEnum(['mikrotik_api', 'mikrotik_radius', 'huawei', 'cisco', 'juniper', 'radius_nas']) type?: string;
  @IsOptional() @IsString() host?: string;
  @IsOptional() @IsString() radiusIncomingHost?: string | null;
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    return value === true || value === 1 || value === '1' || value === 'true';
  })
  @IsBoolean()
  radiusMacCheck?: boolean;
  @IsOptional() @IsNumber() @Type(() => Number) port?: number;
  @IsOptional() @IsString() username?: string;
  @IsOptional() @IsString() password?: string;
  @IsOptional() @IsString() radiusSecret?: string;
  @IsOptional() @IsNumber() @Type(() => Number) radiusPort?: number;
  @IsOptional() @IsString() blockingProfile?: string;
  @IsOptional() @IsString() blockingPool?: string;
  @IsOptional() @IsString() radiusBloqueioCidr?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsEnum(['direct', 'vpn']) connectionType?: string;
  @IsOptional() @IsString() vpnTunnelIp?: string | null;
  @IsOptional() @IsString() fixedIpRangeStart?: string | null;
  @IsOptional() @IsString() fixedIpRangeEnd?: string | null;
}
