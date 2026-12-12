import { IsBoolean, IsEnum, IsInt, IsIP, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class UpdateOltDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(100) model?: string;
  @IsOptional() @IsIP() ip_address?: string;
  @IsOptional() @IsInt() @Min(1) ssh_port?: number;
  @IsOptional() @IsEnum(['ssh', 'telnet']) access_protocol?: 'ssh' | 'telnet';
  @IsOptional() @IsString() @MaxLength(100) username?: string;
  @IsOptional() @IsString() @MaxLength(255) password?: string;
  @IsOptional() @IsString() @MaxLength(255) enable_password?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsInt() @Min(1) default_vlan?: number;
  @IsOptional() @IsString() @MaxLength(50) default_lineprofile?: string;
  @IsOptional() @IsString() @MaxLength(50) default_srvprofile?: string;
  @IsOptional() @IsInt() @Min(0) @Max(4095) default_gemport?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(65535) tr069_profile_id?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(65535) wan_profile_id?: number | null;
  @IsOptional() @IsEnum(['huawei', 'parks', 'zte', '2flex', 'cdata', 'hioso'])
  vendor?: 'huawei' | 'parks' | 'zte' | '2flex' | 'cdata' | 'hioso';
  @IsOptional() @IsString() @MaxLength(80) snmp_community?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(65535) snmp_port?: number;
  @IsOptional() @IsEnum(['1', '2c']) snmp_version?: '1' | '2c';
  @IsOptional() @IsBoolean() monitor_enabled?: boolean;
  @IsOptional() @IsEnum(['gpon', 'epon']) pon_standard?: 'gpon' | 'epon';
}
