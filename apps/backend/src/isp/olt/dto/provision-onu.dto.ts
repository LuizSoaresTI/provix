import { IsBoolean, IsInt, IsNotEmpty, IsObject, IsOptional, Min } from 'class-validator';

export class ProvisionOnuDto {
  @IsInt() @Min(1) template_id: number;
  @IsObject() @IsNotEmpty() onu_data: Record<string, unknown>;
  @IsOptional() @IsBoolean() configure_wan?: boolean;
}
