import { IsBoolean, IsOptional } from 'class-validator';

export class RemoveOnuDto {
  @IsOptional() @IsBoolean() fiber_disconnected_confirmed?: boolean;
}
