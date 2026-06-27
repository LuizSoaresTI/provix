import { IsString, IsOptional, IsEnum, IsNumber, IsBoolean, Min, Max } from 'class-validator';

export class CreateGrupoFiscalDto {
  @IsString()
  nome: string;

  @IsOptional()
  @IsString()
  descricao?: string;

  @IsNumber()
  crt: number;

  @IsEnum(['SCM', 'SVA', 'STFC', 'SeAC', 'Outros'])
  tipo_servico: string;

  @IsString()
  cst_icms: string;

  @IsNumber()
  @Min(0)
  @Max(100)
  aliquota_icms: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  aliquota_pis: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  aliquota_cofins: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  aliquota_fust: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  aliquota_funttel: number;

  @IsString()
  cfop: string;

  @IsOptional()
  @IsString()
  cclass?: string;

  @IsString()
  cst_ibscbs: string;

  @IsOptional()
  @IsString()
  cclasstrib?: string;

  @IsNumber()
  @Min(0)
  @Max(100)
  aliquota_ibsuf: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  aliquota_ibsmun: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  aliquota_cbs: number;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}

export class UpdateGrupoFiscalDto extends CreateGrupoFiscalDto {}

export class VincularGrupoFiscalPlanoDto {
  @IsNumber()
  grupo_fiscal_id: number;
}

export class VincularGrupoFiscalContratoDto {
  @IsOptional()
  @IsNumber()
  grupo_fiscal_id: number | null;
}
