import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateGrupoFiscalDto, UpdateGrupoFiscalDto } from './dto/grupo-fiscal.dto';

const GRUPO_FISCAL_COLS = `id, nome, descricao, crt, tipo_servico, cst_icms, aliquota_icms, aliquota_pis,
  aliquota_cofins, aliquota_fust, aliquota_funttel, cfop, cclass, cst_ibscbs, cclasstrib,
  aliquota_ibsuf, aliquota_ibsmun, aliquota_cbs, ativo, created_at, updated_at`;

@Injectable()
export class NfcomGruposFiscaisService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async findAll(slug: string) {
    const schema = this.schema(slug);
    return this.dataSource.query(
      `SELECT ${GRUPO_FISCAL_COLS} FROM \`${schema}\`.nfcom_grupos_fiscais ORDER BY crt, nome`,
    );
  }

  async findOne(slug: string, id: number) {
    const schema = this.schema(slug);
    const rows = await this.dataSource.query(
      `SELECT ${GRUPO_FISCAL_COLS} FROM \`${schema}\`.nfcom_grupos_fiscais WHERE id = ?`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Grupo fiscal nao encontrado');
    return rows[0];
  }

  async create(slug: string, dto: CreateGrupoFiscalDto) {
    const schema = this.schema(slug);
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.nfcom_grupos_fiscais
       (nome, descricao, crt, tipo_servico, cst_icms, aliquota_icms, aliquota_pis,
        aliquota_cofins, aliquota_fust, aliquota_funttel, cfop, cclass,
        cst_ibscbs, cclasstrib, aliquota_ibsuf, aliquota_ibsmun, aliquota_cbs, ativo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dto.nome,
        dto.descricao || null,
        dto.crt,
        dto.tipo_servico,
        dto.cst_icms,
        dto.aliquota_icms,
        dto.aliquota_pis,
        dto.aliquota_cofins,
        dto.aliquota_fust,
        dto.aliquota_funttel,
        dto.cfop,
        dto.cclass || null,
        dto.cst_ibscbs,
        dto.cclasstrib || null,
        dto.aliquota_ibsuf,
        dto.aliquota_ibsmun,
        dto.aliquota_cbs,
        dto.ativo !== false ? 1 : 0,
      ],
    );
    return this.findOne(slug, result.insertId);
  }

  async update(slug: string, id: number, dto: UpdateGrupoFiscalDto) {
    await this.findOne(slug, id);
    const schema = this.schema(slug);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.nfcom_grupos_fiscais SET
       nome = ?, descricao = ?, crt = ?, tipo_servico = ?, cst_icms = ?,
       aliquota_icms = ?, aliquota_pis = ?, aliquota_cofins = ?,
       aliquota_fust = ?, aliquota_funttel = ?, cfop = ?, cclass = ?,
       cst_ibscbs = ?, cclasstrib = ?, aliquota_ibsuf = ?, aliquota_ibsmun = ?,
       aliquota_cbs = ?, ativo = ?, updated_at = NOW()
       WHERE id = ?`,
      [
        dto.nome,
        dto.descricao || null,
        dto.crt,
        dto.tipo_servico,
        dto.cst_icms,
        dto.aliquota_icms,
        dto.aliquota_pis,
        dto.aliquota_cofins,
        dto.aliquota_fust,
        dto.aliquota_funttel,
        dto.cfop,
        dto.cclass || null,
        dto.cst_ibscbs,
        dto.cclasstrib || null,
        dto.aliquota_ibsuf,
        dto.aliquota_ibsmun,
        dto.aliquota_cbs,
        dto.ativo !== false ? 1 : 0,
        id,
      ],
    );
    return this.findOne(slug, id);
  }

  async remove(slug: string, id: number) {
    await this.findOne(slug, id);
    const schema = this.schema(slug);
    const vinculos = await this.dataSource.query(
      `SELECT
         (SELECT COUNT(*) FROM \`${schema}\`.service_plans WHERE nfcom_grupo_fiscal_id = ?) AS planos,
         (SELECT COUNT(*) FROM \`${schema}\`.contracts WHERE nfcom_grupo_fiscal_id = ?) AS contratos`,
      [id, id],
    );
    if (vinculos[0].planos > 0 || vinculos[0].contratos > 0) {
      throw new BadRequestException(
        'Grupo fiscal esta vinculado a planos ou contratos. Desvincule antes de remover.',
      );
    }
    await this.dataSource.query(`DELETE FROM \`${schema}\`.nfcom_grupos_fiscais WHERE id = ?`, [id]);
    return { sucesso: true };
  }

  async vincularPlano(slug: string, planoId: number, grupoId: number | null) {
    const schema = this.schema(slug);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.service_plans SET nfcom_grupo_fiscal_id = ? WHERE id = ?`,
      [grupoId, planoId],
    );
    return { sucesso: true };
  }

  async vincularContrato(slug: string, contratoId: number, grupoId: number | null) {
    const schema = this.schema(slug);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.contracts SET nfcom_grupo_fiscal_id = ? WHERE id = ?`,
      [grupoId, contratoId],
    );
    return { sucesso: true };
  }

  async resolverGrupoFiscal(slug: string, contratoId: number): Promise<Record<string, unknown>> {
    const schema = this.schema(slug);

    const contratos = await this.dataSource.query(
      `SELECT ct.nfcom_grupo_fiscal_id, ct.service_plan_id
       FROM \`${schema}\`.contracts ct
       WHERE ct.id = ?`,
      [contratoId],
    );
    if (!contratos[0]) throw new NotFoundException('Contrato nao encontrado');
    const contrato = contratos[0];

    if (contrato.nfcom_grupo_fiscal_id) {
      const grupo = await this.findOne(slug, contrato.nfcom_grupo_fiscal_id);
      if (grupo && grupo.ativo) return { ...grupo, origem: 'contrato' };
    }

    const planos = await this.dataSource.query(
      `SELECT nfcom_grupo_fiscal_id FROM \`${schema}\`.service_plans WHERE id = ?`,
      [contrato.service_plan_id],
    );
    if (planos[0]?.nfcom_grupo_fiscal_id) {
      const grupo = await this.findOne(slug, planos[0].nfcom_grupo_fiscal_id);
      if (grupo && grupo.ativo) return { ...grupo, origem: 'plano' };
    }

    const settings = await this.dataSource.query(
      `SELECT nfcom_regime, nfcom_aliquota_icms, nfcom_aliquota_pis, nfcom_aliquota_cofins,
              nfcom_cfop, nfcom_cclass
       FROM \`${schema}\`.provider_settings LIMIT 1`,
    );
    if (!settings[0]) throw new BadRequestException('Configuracoes NFCom nao encontradas');
    const s = settings[0];

    const crt = s.nfcom_regime === 'simples' ? 1 : 3;
    return {
      id: null,
      nome: 'Configuracao Global (fallback)',
      crt,
      tipo_servico: 'SCM',
      cst_icms: crt === 1 ? '90' : parseFloat(s.nfcom_aliquota_icms) > 0 ? '00' : '40',
      aliquota_icms: parseFloat(s.nfcom_aliquota_icms) || 0,
      aliquota_pis: parseFloat(s.nfcom_aliquota_pis) || 0,
      aliquota_cofins: parseFloat(s.nfcom_aliquota_cofins) || 0,
      aliquota_fust: 0,
      aliquota_funttel: 0,
      cfop: s.nfcom_cfop || '5307',
      cclass: s.nfcom_cclass || '0100401',
      cst_ibscbs: crt === 1 ? '400' : '010',
      cclasstrib: null,
      aliquota_ibsuf: 0,
      aliquota_ibsmun: 0,
      aliquota_cbs: crt === 1 ? 0 : 0.9,
      origem: 'provider_settings',
    };
  }
}
