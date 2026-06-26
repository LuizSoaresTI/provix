import { IsString, IsEnum, IsOptional, IsNumber, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateNasDto {
  @IsOptional() @IsString() popId?: string;
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsEnum(['mikrotik_api', 'mikrotik_radius', 'huawei', 'cisco', 'juniper']) type?: string;
  @IsOptional() @IsString() host?: string;
  @IsOptional() @IsNumber() @Type(() => Number) port?: number;
  @IsOptional() @IsString() username?: string;
  @IsOptional() @IsString() password?: string;
  @IsOptional() @IsString() radiusSecret?: string;
  @IsOptional() @IsNumber() @Type(() => Number) radiusPort?: number;
  @IsOptional() @IsString() blockingProfile?: string;
  @IsOptional() @IsString() blockingPool?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsEnum(['direct', 'vpn']) connectionType?: string;
  @IsOptional() @IsString() vpnTunnelIp?: string | null;
  @IsOptional() @IsString() fixedIpRangeStart?: string | null;
  @IsOptional() @IsString() fixedIpRangeEnd?: string | null;
}
