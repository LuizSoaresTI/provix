import { IsEnum, IsOptional, IsDateString, IsInt, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateServiceOrderDto {
  @IsOptional() @IsInt() @Type(() => Number) contractId?: number;
  @IsInt() @Type(() => Number) clientId: number;
  @IsEnum(['instalacao','manutencao','suspensao','reativacao','mudanca_endereco','troca_equipamento']) type: string;
  @IsOptional() @IsEnum(['normal','urgente','critica']) priority?: string;
  @IsOptional() @IsInt() @Type(() => Number) technicianId?: number;
  @IsOptional() @IsString() technicianName?: string;
  @IsOptional() @IsDateString() scheduledAt?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() notes?: string;
}
