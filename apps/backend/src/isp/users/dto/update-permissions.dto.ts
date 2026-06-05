import { IsOptional } from 'class-validator';

export class UpdatePermissionsDto {
  @IsOptional()
  permissions?: Record<string, unknown> | null;
}
