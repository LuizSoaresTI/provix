import { IsString } from 'class-validator';

export class GenerateBatchDto {
  @IsString() referenceMonth: string;
}
