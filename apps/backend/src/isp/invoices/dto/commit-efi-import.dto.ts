import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

const INVOICE_STATUSES = ['pending', 'paid', 'overdue', 'cancelled'] as const;

export class CommitEfiImportLineDto {
  @IsOptional() @IsInt() row_index?: number;

  @IsInt()
  client_id: number;

  @IsInt()
  contract_id: number;

  @IsString()
  gateway_charge_id: string;

  @IsString()
  reference_month: string;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsNumber()
  @Min(0)
  total: number;

  @IsNumber()
  @Min(0)
  discount: number;

  @IsNumber()
  @Min(0)
  fine: number;

  @IsNumber()
  @Min(0)
  interest: number;

  @IsEnum(INVOICE_STATUSES)
  status: (typeof INVOICE_STATUSES)[number];

  @IsString()
  due_date: string;

  @IsOptional() @IsString() boleto_barcode?: string | null;
  @IsOptional() @IsString() paid_at?: string | null;
}

export class CommitEfiImportDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CommitEfiImportLineDto)
  lines: CommitEfiImportLineDto[];
}
