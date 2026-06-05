import { IsOptional, IsEnum, IsString, IsDateString } from 'class-validator';

export class UpdateServiceOrderDto {
  @IsOptional() @IsEnum(['aberta','em_andamento','concluida','cancelada']) status?: string;
  @IsOptional() @IsEnum(['normal','urgente','critica']) priority?: string;
  @IsOptional() @IsString() technicianId?: string;
  @IsOptional() @IsString() technicianName?: string;
  @IsOptional() @IsDateString() scheduledAt?: string;
  @IsOptional() @IsDateString() concludedAt?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() notes?: string;
}
