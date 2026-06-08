import { IsInt, IsNotEmpty, IsObject, Min } from 'class-validator';

export class ProvisionOnuDto {
  @IsInt() @Min(1) template_id: number;
  @IsObject() @IsNotEmpty() onu_data: Record<string, unknown>;
}
