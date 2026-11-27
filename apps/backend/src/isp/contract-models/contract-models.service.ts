import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateContractModelDto } from './dto/create-contract-model.dto';
import { UpdateContractModelDto } from './dto/update-contract-model.dto';
import { PdfService } from '../../shared/pdf/pdf.service';
import {
  resolveContractInstallationAddress,
  toServiceAddressVars,
} from '../contracts/contract-installation-address.util';

@Injectable()
export class ContractModelsService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private pdfService: PdfService,
  ) {}

  async findAll(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(`SELECT * FROM \`${schema}\`.\`contract_models\` ORDER BY name ASC`);
  }

  async findOne(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [model] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`contract_models\` WHERE id = ?`, [id]);
    if (!model) throw new NotFoundException('Modelo não encontrado');
    return model;
  }

  async create(providerSlug: string, dto: CreateContractModelDto) {
    const schema = `provix_isp_${providerSlug}`;
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`contract_models\` (name, type, contract_content, adhesion_content) VALUES (?, ?, ?, ?)`,
      [dto.name, dto.type, dto.contractContent || null, dto.adhesionContent || null]
    );
    return this.findOne(providerSlug, result.insertId);
  }

  async update(providerSlug: string, id: string, dto: UpdateContractModelDto) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);
    const fields: string[] = [];
    const values: any[] = [];
    if (dto.name) { fields.push('name = ?'); values.push(dto.name); }
    if (dto.type) { fields.push('type = ?'); values.push(dto.type); }
    if (dto.contractContent !== undefined) { fields.push('contract_content = ?'); values.push(dto.contractContent); }
    if (dto.adhesionContent !== undefined) { fields.push('adhesion_content = ?'); values.push(dto.adhesionContent); }
    if (fields.length > 0) { values.push(id); await this.dataSource.query(`UPDATE \`${schema}\`.\`contract_models\` SET ${fields.join(', ')} WHERE id = ?`, values); }
    return this.findOne(providerSlug, id);
  }

  async toggleStatus(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    const model = await this.findOne(providerSlug, id);
    await this.dataSource.query(`UPDATE \`${schema}\`.\`contract_models\` SET is_active = ? WHERE id = ?`, [model.is_active ? 0 : 1, id]);
    return this.findOne(providerSlug, id);
  }

  private replaceVariables(html: string, variables: Record<string, string>): string {
    let result = html;
    for (const [key, value] of Object.entries(variables)) {
      result = result.replace(new RegExp(key, 'g'), value || '');
    }
    return result;
  }

  async generatePdf(providerSlug: string, contractId: string): Promise<Buffer> {
    const schema = `provix_isp_${providerSlug}`;

    // Fetch contract with joins
    const [rgColumn] = await this.dataSource.query(
      `SELECT 1 AS ok FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'clients' AND COLUMN_NAME = 'rg' LIMIT 1`,
      [schema],
    );
    const rgSql = rgColumn ? 'cl.rg' : "'' AS rg";
    const [contract] = await this.dataSource.query(
      `SELECT co.*, cl.name as client_name, cl.cpf_cnpj, ${rgSql}, cl.phone, cl.whatsapp, cl.email as client_email,
       cl.address_street, cl.address_number, cl.address_complement, cl.address_neighborhood,
       cl.address_city, cl.address_state, cl.address_zip, cl.address_ibge_code, cl.address_zone,
       cl.address_lat, cl.address_lng,
       sp.name as plan_name, sp.download_mbps, sp.upload_mbps
       FROM \`${schema}\`.\`contracts\` co
       LEFT JOIN \`${schema}\`.\`clients\` cl ON cl.id = co.client_id
       LEFT JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = co.service_plan_id
       WHERE co.id = ?`, [contractId]
    );
    if (!contract) throw new NotFoundException('Contrato não encontrado');

    // Fetch contract model
    let contractModel: any = null;
    if (contract.contract_model_id) {
      [contractModel] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`contract_models\` WHERE id = ?`, [contract.contract_model_id]);
    }
    if (!contractModel) throw new NotFoundException('Modelo de contrato não vinculado ao contrato');

    // Fetch provider data
    const [provider] = await this.dataSource.query(
      `SELECT * FROM \`provix_core\`.\`providers\` WHERE db_schema = ?`, [`provix_isp_${providerSlug}`]
    );

    // Comodato
    const [comodato] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`comodatos\` WHERE contract_id = ? AND status = 'active' LIMIT 1`, [contractId]);

    const resolvedInstall = resolveContractInstallationAddress(contract, contract);
    const serviceAddr = toServiceAddressVars(resolvedInstall);

    const variables: Record<string, string> = {
      EMPRESA_NOME: provider?.company_name || '',
      EMPRESA_FANTASIA: provider?.trade_name || provider?.company_name || '',
      EMPRESA_CNPJ: provider?.cnpj || '',
      EMPRESA_ENDERECO: provider?.street || '',
      EMPRESA_BAIRRO: provider?.neighborhood || '',
      EMPRESA_CIDADE: provider?.city || '',
      EMPRESA_UF: provider?.state || '',
      EMPRESA_TELEFONE: provider?.phone || '',
      EMPRESA_MAIL: provider?.email || '',
      EMPRESA_SITE: provider?.website || '',
      CLIENTE_CONTRATO_ID: String(contractId).slice(0, 8).toUpperCase(),
      CLIENTE_NOME: contract.client_name || '',
      CLIENTE_CPFCNPJ: contract.cpf_cnpj || '',
      CLIENTE_RGIE: contract.rg || '',
      CLIENTE_TELEFONES: contract.whatsapp || contract.phone || '',
      CLIENTE_EMAIL: contract.client_email || '',
      SERVICO_ENDERECO: serviceAddr.SERVICO_ENDERECO,
      SERVICO_NUMERO: serviceAddr.SERVICO_NUMERO,
      SERVICO_BAIRRO: serviceAddr.SERVICO_BAIRRO,
      SERVICO_CEP: serviceAddr.SERVICO_CEP,
      SERVICO_CIDADE: serviceAddr.SERVICO_CIDADE,
      SERVICO_UF: serviceAddr.SERVICO_UF,
      SERVICO_COMPLEMENTO: serviceAddr.SERVICO_COMPLEMENTO,
      SERVICO_PONTOREFERENCIA: contract.reference_point || '',
      PLANO_DESCRICAO: contract.plan_name || '',
      PLANO_UPLOAD_VELOCIDADE: `${contract.upload_mbps || 0} Mbps`,
      PLANO_DOWNLOAD_VELOCIDADE: `${contract.download_mbps || 0} Mbps`,
      PLANO_VALOR: Number(contract.price || 0).toFixed(2).replace('.', ','),
      PLANO_VDESCONTO: '0,00',
      PLANO_VVALOR: Number(contract.price || 0).toFixed(2).replace('.', ','),
      COBRANCA_DIAVENCIMENTO: String(contract.due_day || 10),
      SERVICO_LOGIN: contract.pppoe_username || '',
      SERVICO_PASSWORD: contract.pppoe_password || '',
      SERVICO_MODOAQUISICAO: contract.acquisition_mode || 'comodato',
      SERVICO_INSTALACAO_VALOR: Number(contract.installation_fee || 0).toFixed(2).replace('.', ','),
      TIPO_EQUIPAMENTO: comodato ? `${comodato.equipment_type || ''} ${comodato.brand || ''} ${comodato.model || ''}`.trim() : '',
      FIDELIDADE_BENEFICIOS: 'ISENTO',
      FIDELIDADE_IDESCONTO: 'ISENTO',
      DATA_CONTRATO: new Date(contract.start_date || new Date()).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }),
    };

    const contractHtml = this.replaceVariables(contractModel.contract_content || '', variables);
    const adhesionHtml = this.replaceVariables(contractModel.adhesion_content || '', variables);

    const fullHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <style>
    @page { margin: 2cm; size: A4; }
    body { font-family: Arial, sans-serif; font-size: 12px; line-height: 1.6; color: #000; }
    h1 { font-size: 14px; text-align: center; margin-bottom: 16px; }
    h2 { font-size: 12px; margin-top: 20px; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0; }
    table td, table th { border: 1px solid #ccc; padding: 6px 8px; font-size: 11px; }
    .page-break { page-break-after: always; }
  </style>
</head>
<body>
  ${contractHtml}
  <div class="page-break"></div>
  ${adhesionHtml}
</body>
</html>`;

    return this.pdfService.htmlToPdf(fullHtml);
  }
}
