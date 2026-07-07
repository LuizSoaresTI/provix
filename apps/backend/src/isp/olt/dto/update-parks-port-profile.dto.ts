import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class UpdateParksPortProfileDto {
  @IsOptional() @IsInt() @Min(1) gpon_port?: number;
  @IsOptional() @IsEnum(['bridge', 'router']) mode?: 'bridge' | 'router';
  @IsOptional() @IsInt() @Min(1) vlan?: number;
  @IsOptional() @IsString() @MaxLength(100) flow_profile?: string;
  @IsOptional() @IsString() @MaxLength(100) vlan_translation_profile?: string;
}
