import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class UpdateOltDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(100) model?: string;
  @IsOptional() @IsString() @MaxLength(45) ip_address?: string;
  @IsOptional() @IsInt() @Min(1) ssh_port?: number;
  @IsOptional() @IsString() @MaxLength(100) username?: string;
  @IsOptional() @IsString() @MaxLength(255) password?: string;
  @IsOptional() @IsString() @MaxLength(255) enable_password?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsInt() @Min(1) default_vlan?: number;
  @IsOptional() @IsString() @MaxLength(50) default_lineprofile?: string;
  @IsOptional() @IsString() @MaxLength(50) default_srvprofile?: string;
  @IsOptional() @IsEnum(['huawei', 'parks', 'zte', '2flex']) vendor?: 'huawei' | 'parks' | 'zte' | '2flex';
}
