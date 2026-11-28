import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RejectPreRegistrationDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
