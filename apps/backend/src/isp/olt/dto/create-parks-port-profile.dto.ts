import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateParksPortProfileDto {
  @IsInt() @Min(1) gpon_port: number;
  @IsEnum(['bridge', 'router']) mode: 'bridge' | 'router';
  @IsInt() @Min(1) vlan: number;
  @IsString() @IsNotEmpty() @MaxLength(100) flow_profile: string;
  @IsOptional() @IsString() @MaxLength(100) vlan_translation_profile?: string;
}
