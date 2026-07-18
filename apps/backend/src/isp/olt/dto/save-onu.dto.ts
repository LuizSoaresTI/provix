import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class SaveOnuDto {
  @IsInt() @Min(1) olt_id: number;
  @IsString() @IsNotEmpty() @MaxLength(50) serial_number: string;
  @IsOptional() @IsString() @MaxLength(50) onu_type?: string;
  @IsOptional() @IsInt() @Min(0) slot?: number;
  @IsInt() @Min(0) port: number;
  @IsOptional() @IsInt() @Min(0) ont_id?: number;
  @IsOptional() @IsString() @MaxLength(50) lineprofile?: string;
  @IsOptional() @IsString() @MaxLength(50) srvprofile?: string;
  @IsOptional() @IsInt() @Min(1) vlan?: number;
  @IsOptional() @IsString() @MaxLength(255) descricao?: string;
}
