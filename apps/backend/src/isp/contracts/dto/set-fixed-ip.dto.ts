import { Allow, IsOptional, IsString, ValidateIf } from 'class-validator';

export class SetFixedIpDto {
  @Allow()
  ip_address: string | null;
}
