import { IsString, IsEnum, IsOptional, IsDateString } from 'class-validator';

export class CreateServiceOrderDto {
  @IsOptional() @IsString() contractId?: string;
  @IsString() clientId: string;
  @IsEnum(['instalacao','manutencao','suspensao','reativacao','mudanca_endereco','troca_equipamento']) type: string;
  @IsOptional() @IsEnum(['normal','urgente','critica']) priority?: string;
  @IsOptional() @IsString() technicianId?: string;
  @IsOptional() @IsString() technicianName?: string;
  @IsOptional() @IsDateString() scheduledAt?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() notes?: string;
}
