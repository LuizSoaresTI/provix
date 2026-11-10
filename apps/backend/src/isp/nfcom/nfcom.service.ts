import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import * as fs from 'fs';
import * as path from 'path';
import { ZipArchive } from 'archiver';
import { Response } from 'express';
import { getCertsDir, getProvixRoot } from '../../common/paths';
import { encrypt, decrypt } from '../../common/utils/crypto.util';
import { UpdateNfcomSettingsDto } from './dto/nfcom.dto';
import { NfcomGruposFiscaisService } from './nfcom-grupos-fiscais.service';
import { NfcomDanfeService } from './nfcom-danfe.service';
import { montarXmlDistribuicaoNfcom } from './nfcom-xml-distribuicao';

const NFCOM_SERVICE_URL = process.env.NFCOM_SERVICE_URL || 'http://127.0.0.1:5001';

function detalheComunicacaoNfcom(err: any): string {
  const data = err?.response?.data;
  if (typeof data?.erro === 'string' && data.erro.trim()) return data.erro.trim().slice(0, 500);
  if (typeof err?.message === 'string' && err.message.trim()) return err.message.trim().slice(0, 500);
  return 'falha sem detalhe';
}

export const NFCOM_POP_BLOQUEADO_MSG =
  'Este POP nao esta habilitado a emitir nota fiscal NFCom';

export const NFCOM_FORA_DO_PRAZO_MSG =
  'A SEFAZ nao permite cancelar esta NFCom. A autorizacao e anterior ao prazo de 120 horas apos o fim do mes da autorizacao. A nota continua autorizada.';

@Injectable()
export class NfcomService {
  private readonly logger = new Logger(NfcomService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private httpService: HttpService,
    private gruposFiscaisService: NfcomGruposFiscaisService,
    private danfeService: NfcomDanfeService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private partesHojeFortaleza() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Fortaleza',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const ano = parts.find((parte) => parte.type === 'year')?.value || '';
    const mes = parts.find((parte) => parte.type === 'month')?.value || '';
    const dia = parts.find((parte) => parte.type === 'day')?.value || '';
    return { competencia: `${ano}-${mes}`, data: `${ano}-${mes}-${dia}` };
  }

  private competenciaAtual(): string {
    return this.partesHojeFortaleza().competencia;
  }

  private dataHojeFortaleza(): string {
    return this.partesHojeFortaleza().data;
  }

  private notaAtrasada(competencia: string | null | undefined): boolean {
    const comp = String(competencia || '').slice(0, 7);
    return /^\d{4}-\d{2}$/.test(comp) && comp < this.competenciaAtual();
  }

  private rejeicaoForaDoPrazo(texto: string): boolean {
    return /prazo permitido|anterior ao prazo/i.test(texto);
  }

  private textoExcecao(err: unknown): string {
    if (err instanceof BadRequestException) {
      const res = err.getResponse();
      if (typeof res === 'string') return res;
      if (res && typeof res === 'object' && 'message' in res) {
        const msg = (res as { message: string | string[] }).message;
        return Array.isArray(msg) ? msg.join(' ') : String(msg);
      }
    }
    if (err instanceof Error) return err.message;
    return String(err || '');
  }

  /** Fim do mes da autorizacao, em Fortaleza, mais 120 horas e 5 minutos de tolerancia. */
  private autorizacaoForaDoPrazoCancelamento(instante: Date): boolean {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Fortaleza',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(instante);
    const year = Number(parts.find((parte) => parte.type === 'year')?.value);
    const month = Number(parts.find((parte) => parte.type === 'month')?.value);
    if (!year || !month) return false;
    const proximoMes = month === 12 ? 1 : month + 1;
    const anoSeguinte = month === 12 ? year + 1 : year;
    const inicioMesSeguinteUtc = Date.UTC(anoSeguinte, proximoMes - 1, 1, 3, 0, 0);
    const limite = inicioMesSeguinteUtc + (120 * 60 + 5) * 60 * 1000;
    return Date.now() > limite;
  }

  private instanteAutorizacao(
    dhRecbto: string | null | undefined,
    emitidaAt: string | Date | null | undefined,
  ): Date | null {
    const recebido = String(dhRecbto || '').trim();
    if (recebido) {
      const data = new Date(recebido);
      if (!Number.isNaN(data.getTime())) return data;
    }
    if (emitidaAt instanceof Date && !Number.isNaN(emitidaAt.getTime())) return emitidaAt;
    const texto = String(emitidaAt || '').trim();
    if (!texto) return null;
    const normalizado = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(texto)
      ? `${texto.replace(' ', 'T')}Z`
      : texto;
    const data = new Date(normalizado);
    return Number.isNaN(data.getTime()) ? null : data;
  }

  private validarDataEmissao(valor: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
      throw new BadRequestException('Data de emissao invalida');
    }
    const [ano, mes, dia] = valor.split('-').map(Number);
    const data = new Date(Date.UTC(ano, mes - 1, dia));
    if (
      data.getUTCFullYear() !== ano ||
      data.getUTCMonth() !== mes - 1 ||
      data.getUTCDate() !== dia
    ) {
      throw new BadRequestException('Data de emissao invalida');
    }
  }

  /**
   * POP efetivo: COALESCE(contracts.pop_id, nas.pop_id).
   * Se nao resolvivel (ambos NULL), permite — legado/cadastro incompleto.
   */
  async assertPopPermiteNfcom(slug: string, contractId: number | null | undefined): Promise<void> {
    if (!contractId) return;

    const schema = this.schema(slug);
    const rows = await this.dataSource.query(
      `SELECT COALESCE(ct.pop_id, n.pop_id) AS pop_efetivo, p.emite_nfcom
       FROM \`${schema}\`.contracts ct
       LEFT JOIN \`${schema}\`.nas n ON n.id = ct.nas_id
       LEFT JOIN \`${schema}\`.pops p ON p.id = COALESCE(ct.pop_id, n.pop_id)
       WHERE ct.id = ?`,
      [contractId],
    );
    if (!rows[0]) throw new NotFoundException('Contrato nao encontrado');

    const { pop_efetivo, emite_nfcom } = rows[0];
    if (pop_efetivo == null) return;
    if (Number(emite_nfcom) === 0) {
      throw new BadRequestException(NFCOM_POP_BLOQUEADO_MSG);
    }
  }

  /** Filtro SQL: contratos sem POP efetivo ou com POP que emite NFCom. */
  private lotePopPermiteFilter(schema: string): string {
    return `AND (
      COALESCE(ct.pop_id, n.pop_id) IS NULL
      OR EXISTS (
        SELECT 1 FROM \`${schema}\`.pops p
        WHERE p.id = COALESCE(ct.pop_id, n.pop_id) AND p.emite_nfcom = 1
      )
    )`;
  }

  private async logFaturasOmitidasPorPop(slug: string, competencia: string): Promise<void> {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT COUNT(DISTINCT i.id) AS qtd
       FROM \`${schema}\`.invoices i
       LEFT JOIN \`${schema}\`.clients c ON c.id = i.client_id
       LEFT JOIN \`${schema}\`.contracts ct ON ct.id = i.contract_id
       LEFT JOIN \`${schema}\`.nas n ON n.id = ct.nas_id
       WHERE i.reference_month = ?
         AND i.status != 'cancelled'
         AND c.nfcom_automatica = 1
         AND COALESCE(ct.pop_id, n.pop_id) IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM \`${schema}\`.pops p
           WHERE p.id = COALESCE(ct.pop_id, n.pop_id) AND p.emite_nfcom = 1
         )`,
      [competencia],
    );
    const qtd = Number(row?.qtd || 0);
    if (qtd > 0) {
      this.logger.log(
        `[NFCom] ${slug} competencia ${competencia}: ${qtd} fatura(s) omitida(s) do lote — POP sem emissao NFCom habilitada`,
      );
    }
  }

  async getSettings(slug: string) {
    const rows = await this.dataSource.query(
      `SELECT id, nfcom_ativo, nfcom_aprovacao_automatica, nfcom_ambiente, nfcom_serie, nfcom_regime,
              nfcom_aliquota_icms, nfcom_aliquota_pis, nfcom_aliquota_cofins,
              nfcom_cclass, nfcom_cfop, nfcom_inscricao_estadual,
              nfcom_mensagem_contribuinte,
              (nfcom_cert_senha IS NOT NULL AND nfcom_cert_senha != '') AS cert_senha_configured
       FROM \`${this.schema(slug)}\`.provider_settings LIMIT 1`,
    );
    return rows[0] || null;
  }

  async updateSettings(slug: string, dto: UpdateNfcomSettingsDto) {
    const payload: Record<string, unknown> = { ...dto };
    if (payload.nfcom_ativo !== undefined) {
      payload.nfcom_ativo = payload.nfcom_ativo ? 1 : 0;
    }
    if (payload.nfcom_aprovacao_automatica !== undefined) {
      payload.nfcom_aprovacao_automatica = payload.nfcom_aprovacao_automatica ? 1 : 0;
    }
    if (payload.nfcom_cert_senha) {
      payload.nfcom_cert_senha = encrypt(String(payload.nfcom_cert_senha));
    }
    const keys = Object.keys(payload);
    if (keys.length === 0) {
      return this.getSettings(slug);
    }
    const fields = keys.map((k) => `\`${k}\` = ?`).join(', ');
    const values = Object.values(payload);
    await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.provider_settings SET ${fields} WHERE id = 1`,
      values,
    );
    return this.getSettings(slug);
  }

  async uploadCertificado(slug: string, fileBuffer: Buffer, _originalName: string) {
    const certDir = getCertsDir(slug);
    const certPath = path.join(certDir, 'nfcom.pfx');
    fs.writeFileSync(certPath, fileBuffer);
    this.logger.log(`Certificado NFCom salvo em ${certPath} para provedor ${slug}`);
    return { sucesso: true, caminho: certPath };
  }

  async findAll(
    slug: string,
    filters: { competencia?: string; status?: string; tipo?: string; popId?: number; semFatura?: boolean },
  ) {
    const schema = this.schema(slug);
    let where = '1=1';
    const params: unknown[] = [];
    if (filters.competencia) {
      where += ' AND n.competencia = ?';
      params.push(filters.competencia);
    }
    if (filters.semFatura) {
      where += " AND n.status = 'rejeitada' AND i.id IS NULL";
    } else if (filters.status) {
      where += ' AND n.status = ?';
      params.push(filters.status);
    }
    if (filters.tipo) {
      where += ' AND n.tipo = ?';
      params.push(filters.tipo);
    }
    if (filters.popId) {
      where += ' AND COALESCE(ct.pop_id, nas.pop_id) = ?';
      params.push(filters.popId);
    }
    const joinFatura = filters.semFatura
      ? `LEFT JOIN \`${schema}\`.invoices i ON i.id = n.invoice_id`
      : '';
    return this.dataSource.query(
      `SELECT n.id, n.invoice_id, n.contract_id, n.client_id, n.competencia, n.numero, n.serie,
              n.tipo, n.status, n.valor, n.ambiente, n.chave_acesso, n.protocolo,
              n.erro_codigo, n.erro_mensagem, n.emitida_at, n.cancelada_at, n.created_at, n.updated_at,
              c.name AS client_name, c.cpf_cnpj,
              COALESCE(ct.pop_id, nas.pop_id) AS pop_id, p.name AS pop_name
       FROM \`${schema}\`.nfcoms n
       LEFT JOIN \`${schema}\`.clients c ON c.id = n.client_id
       LEFT JOIN \`${schema}\`.contracts ct ON ct.id = n.contract_id
       LEFT JOIN \`${schema}\`.nas nas ON nas.id = ct.nas_id
       LEFT JOIN \`${schema}\`.pops p ON p.id = COALESCE(ct.pop_id, nas.pop_id)
       ${joinFatura}
       WHERE ${where}
       ORDER BY n.created_at DESC
       LIMIT 500`,
      params,
    );
  }

  async excluirRejeitadasSemFatura(
    slug: string,
    filters: { competencia: string; popId?: number },
  ) {
    const schema = this.schema(slug);
    let where = "n.status = 'rejeitada' AND i.id IS NULL AND n.competencia = ?";
    const params: unknown[] = [filters.competencia];
    if (filters.popId) {
      where += ' AND COALESCE(ct.pop_id, nas.pop_id) = ?';
      params.push(filters.popId);
    }
    const result = await this.dataSource.query(
      `DELETE n FROM \`${schema}\`.nfcoms n
       LEFT JOIN \`${schema}\`.invoices i ON i.id = n.invoice_id
       LEFT JOIN \`${schema}\`.contracts ct ON ct.id = n.contract_id
       LEFT JOIN \`${schema}\`.nas nas ON nas.id = ct.nas_id
       WHERE ${where}`,
      params,
    );
    const excluidas = Number(result?.affectedRows ?? result?.[0]?.affectedRows ?? 0);
    this.logger.log(
      `NFCom rejeitadas sem fatura excluidas slug=${slug} competencia=${filters.competencia} pop=${filters.popId || '-'} qtd=${excluidas}`,
    );
    return { excluidas };
  }

  async resumoPorPop(slug: string, competencia: string) {
    const schema = this.schema(slug);
    return this.dataSource.query(
      `SELECT COALESCE(ct.pop_id, nas.pop_id) AS pop_id,
              p.name AS pop_name,
              CAST(SUM(CASE WHEN n.status = 'autorizada' THEN 1 ELSE 0 END) AS UNSIGNED) AS autorizadas,
              CAST(SUM(CASE WHEN n.status = 'rejeitada' THEN 1 ELSE 0 END) AS UNSIGNED) AS rejeitadas
       FROM \`${schema}\`.nfcoms n
       LEFT JOIN \`${schema}\`.contracts ct ON ct.id = n.contract_id
       LEFT JOIN \`${schema}\`.nas nas ON nas.id = ct.nas_id
       LEFT JOIN \`${schema}\`.pops p ON p.id = COALESCE(ct.pop_id, nas.pop_id)
       WHERE n.competencia = ?
       GROUP BY COALESCE(ct.pop_id, nas.pop_id), p.name
       ORDER BY p.name`,
      [competencia],
    );
  }

  async findOne(slug: string, id: number) {
    const rows = await this.dataSource.query(
      `SELECT n.id, n.invoice_id, n.contract_id, n.client_id, n.competencia, n.numero, n.serie,
              n.tipo, n.status, n.valor, n.ambiente, n.chave_acesso, n.protocolo,
              n.erro_codigo, n.erro_mensagem, n.motivo_cancelamento, n.emitida_at, n.cancelada_at,
              n.xml_enviado, n.xml_retorno,
              n.created_at, n.updated_at,
              c.name AS client_name, c.cpf_cnpj, i.reference_month, i.total, i.amount
       FROM \`${this.schema(slug)}\`.nfcoms n
       LEFT JOIN \`${this.schema(slug)}\`.clients c ON c.id = n.client_id
       LEFT JOIN \`${this.schema(slug)}\`.invoices i ON i.id = n.invoice_id
       WHERE n.id = ?`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('NFCom nao encontrada');
    if (['autorizada', 'cancelada'].includes(rows[0].status)) {
      rows[0].xml_enviado = montarXmlDistribuicaoNfcom(rows[0].xml_enviado, rows[0].xml_retorno);
    }
    return rows[0];
  }

  async findByInvoice(slug: string, invoiceId: number) {
    return this.dataSource.query(
      `SELECT id, invoice_id, contract_id, client_id, competencia, numero, serie, tipo, status,
              valor, ambiente, chave_acesso, protocolo, erro_codigo, erro_mensagem,
              emitida_at, cancelada_at, created_at, updated_at
       FROM \`${this.schema(slug)}\`.nfcoms WHERE invoice_id = ? ORDER BY created_at DESC`,
      [invoiceId],
    );
  }

  private async coletarDadosEmissao(slug: string, invoiceId: number) {
    const schema = this.schema(slug);

    const invoices = await this.dataSource.query(
      `SELECT i.id, i.client_id, i.contract_id, i.reference_month, i.due_date, i.boleto_barcode,
              COALESCE(i.total, i.amount) AS valor_fatura,
              c.name AS client_name, c.cpf_cnpj, c.email, c.phone,
              c.address_street, c.address_number, c.address_complement,
              c.address_neighborhood, c.address_city, c.address_state,
              c.address_zip, c.ie_indicador, c.inscricao_estadual,
              ct.id AS contract_id, ct.start_date,
              sp.name AS plan_name
       FROM \`${schema}\`.invoices i
       LEFT JOIN \`${schema}\`.clients c ON c.id = i.client_id
       LEFT JOIN \`${schema}\`.contracts ct ON ct.id = i.contract_id
       LEFT JOIN \`${schema}\`.service_plans sp ON sp.id = ct.service_plan_id
       WHERE i.id = ? AND i.status != 'cancelled'`,
      [invoiceId],
    );
    if (!invoices[0]) throw new NotFoundException('Fatura nao encontrada ou cancelada');
    const invoice = invoices[0];

    await this.assertPopPermiteNfcom(slug, invoice.contract_id);

    const settings = await this.dataSource.query(
      `SELECT nfcom_ativo, nfcom_aprovacao_automatica, nfcom_ambiente, nfcom_serie, nfcom_regime, nfcom_cfop, nfcom_cclass,
              nfcom_aliquota_icms, nfcom_aliquota_pis, nfcom_aliquota_cofins,
              nfcom_inscricao_estadual, nfcom_cert_senha
       FROM \`${schema}\`.provider_settings LIMIT 1`,
    );
    const cfg = settings[0];
    if (!cfg) throw new BadRequestException('Configuracoes NFCom nao encontradas');
    if (!cfg.nfcom_ativo) throw new BadRequestException('NFCom nao esta habilitada para este provedor');

    const providers = await this.dataSource.query(
      `SELECT p.company_name AS razao_social, p.cnpj, p.street AS address_street,
              p.number AS address_number, p.complement AS address_complement,
              p.neighborhood AS address_neighborhood, p.city AS address_city,
              p.state AS address_state, p.zip_code AS address_zip, p.phone
       FROM provix_core.providers p
       WHERE p.slug = ?`,
      [slug],
    );
    if (!providers[0]) throw new BadRequestException('Dados do provedor nao encontrados');
    const provider = providers[0];

    const certPath = path.join(getCertsDir(slug), 'nfcom.pfx');
    if (!fs.existsSync(certPath)) {
      throw new BadRequestException(
        'Certificado A1 NFCom nao encontrado. Faca o upload em Configuracoes > NFCom.',
      );
    }

    const certSenha = this.decryptSenha(cfg.nfcom_cert_senha);

    const lastNum = await this.dataSource.query(
      `SELECT MAX(numero) AS ultimo FROM \`${schema}\`.nfcoms WHERE serie = ? AND ambiente = ?`,
      [cfg.nfcom_serie, cfg.nfcom_ambiente],
    );
    const numero = (lastNum[0]?.ultimo || 0) + 1;

    const cmunEmit = this.getCMun(provider.address_city, provider.address_state);
    const cmunDest = this.getCMun(invoice.address_city, invoice.address_state);
    const cufRN = 24;

    const grupoFiscal = await this.gruposFiscaisService.resolverGrupoFiscal(slug, invoice.contract_id);

    const docDest = String(invoice.cpf_cnpj || '').replace(/\D/g, '');
    const ieDest = docDest.length === 14
      ? String(invoice.inscricao_estadual || '').replace(/\D/g, '').slice(0, 14)
      : '';
    const ieIndicadorDest = ieDest
      ? 'contribuinte'
      : (invoice.ie_indicador || 'nao_contribuinte');

    const payload = {
      cert_path: certPath,
      cert_senha: certSenha,
      numero,
      competencia: invoice.reference_month,
      client_id: invoice.client_id,
      contrato_id: invoice.contract_id,
      contrato_inicio: invoice.start_date,
      emitente: {
        cnpj: provider.cnpj,
        razao_social: provider.razao_social,
        logradouro: provider.address_street || '',
        numero_end: provider.address_number || 'S/N',
        complemento: provider.address_complement || '',
        bairro: provider.address_neighborhood || '',
        municipio: provider.address_city || '',
        uf: provider.address_state || 'RN',
        cep: provider.address_zip || '',
        fone: provider.phone || '',
        ie: cfg.nfcom_inscricao_estadual || '',
        cmun: cmunEmit,
        cuf: cufRN,
        crt: cfg.nfcom_regime === 'simples' ? 1 : 3,
      },
      destinatario: {
        cpf_cnpj: invoice.cpf_cnpj,
        nome: invoice.client_name,
        ie_indicador: ieIndicadorDest,
        ie: ieDest,
        logradouro: invoice.address_street || '',
        numero_end: invoice.address_number || 'S/N',
        complemento: invoice.address_complement || '',
        bairro: invoice.address_neighborhood || '',
        municipio: invoice.address_city || '',
        uf: invoice.address_state || 'RN',
        cep: invoice.address_zip || '',
        fone: invoice.phone || '',
        email: invoice.email || '',
        cmun: cmunDest,
      },
      fatura: {
        invoice_id: invoiceId,
        valor: parseFloat(invoice.valor_fatura),
        descricao: `Servico de internet - ${invoice.plan_name || 'Plano'}`,
        due_date: invoice.due_date,
        boleto_barcode: invoice.boleto_barcode || '',
      },
      fiscal: {
        ambiente: cfg.nfcom_ambiente,
        serie: cfg.nfcom_serie,
        cfop: grupoFiscal.cfop,
        cclass: grupoFiscal.cclass,
        crt: grupoFiscal.crt,
        cst_icms: grupoFiscal.cst_icms,
        aliquota_icms: grupoFiscal.aliquota_icms,
        aliquota_pis: grupoFiscal.aliquota_pis,
        aliquota_cofins: grupoFiscal.aliquota_cofins,
        aliquota_fust: grupoFiscal.aliquota_fust,
        aliquota_funttel: grupoFiscal.aliquota_funttel,
        cst_ibscbs: grupoFiscal.cst_ibscbs,
        cclasstrib: grupoFiscal.cclasstrib,
        aliquota_ibsuf: grupoFiscal.aliquota_ibsuf,
        aliquota_ibsmun: grupoFiscal.aliquota_ibsmun,
        aliquota_cbs: grupoFiscal.aliquota_cbs,
      },
    };

    return { schema, invoice, cfg, certPath, certSenha, numero, payload };
  }

  async preparar(slug: string, invoiceId: number) {
    const schema = this.schema(slug);

    const existing = await this.dataSource.query(
      `SELECT id, status FROM \`${schema}\`.nfcoms
       WHERE invoice_id = ? AND status IN ('autorizada', 'pendente_aprovacao') AND tipo = 'normal' LIMIT 1`,
      [invoiceId],
    );
    if (existing.length > 0) {
      throw new BadRequestException('Ja existe NFCom autorizada ou pendente de aprovacao para esta fatura');
    }

    const { invoice, cfg, payload } = await this.coletarDadosEmissao(slug, invoiceId);

    const insert = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.nfcoms
       (invoice_id, contract_id, client_id, competencia, numero, serie, tipo, status, valor, ambiente, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'normal', 'pendente_aprovacao', ?, ?, NOW(), NOW())`,
      [
        invoiceId,
        invoice.contract_id,
        invoice.client_id,
        invoice.reference_month,
        payload.numero,
        cfg.nfcom_serie,
        invoice.valor_fatura,
        cfg.nfcom_ambiente,
      ],
    );
    const nfcomId = insert.insertId;

    try {
      const response = await firstValueFrom(
        this.httpService.post(`${NFCOM_SERVICE_URL}/nfcom/preparar`, payload, { timeout: 60000 }),
      );
      const result = response.data;

      await this.dataSource.query(
        `UPDATE \`${schema}\`.nfcoms SET
         status = 'pendente_aprovacao', chave_acesso = ?, xml_enviado = ?, updated_at = NOW()
         WHERE id = ?`,
        [result.chave, result.xml_assinado, nfcomId],
      );
      if (cfg.nfcom_aprovacao_automatica) {
        try {
          const dataAuto = this.notaAtrasada(invoice.reference_month)
            ? this.dataHojeFortaleza()
            : undefined;
          const tx = await this.aprovarETransmitir(slug, nfcomId, dataAuto);
          return {
            ...result,
            ...tx,
            nfcom_id: nfcomId,
            status: tx.autorizada ? 'autorizada' : 'rejeitada',
            preparada: true,
            transmitida: true,
            autorizada: !!tx.autorizada,
          };
        } catch (txErr: any) {
          this.logger.error(
            `[NFCom] Aprovacao automatica falhou ${slug} nfcom=${nfcomId}: ${txErr.message}`,
          );
          return {
            ...result,
            nfcom_id: nfcomId,
            status: 'pendente_aprovacao',
            preparada: true,
            transmitida: false,
            aprovacao_automatica_erro: txErr.message,
          };
        }
      }
      return { ...result, nfcom_id: nfcomId, status: 'pendente_aprovacao' };
    } catch (err: any) {
      await this.dataSource.query(
        `UPDATE \`${schema}\`.nfcoms SET status = 'rejeitada', erro_mensagem = ?, updated_at = NOW() WHERE id = ?`,
        [detalheComunicacaoNfcom(err), nfcomId],
      );
      throw new BadRequestException(`Erro ao preparar NFCom: ${detalheComunicacaoNfcom(err)}`);
    }
  }

  private async reassinarComDataEmissao(
    slug: string,
    nfcom: { id: number; invoice_id: number; numero: number },
    dataEmissao: string,
  ) {
    const schema = this.schema(slug);
    const { payload } = await this.coletarDadosEmissao(slug, nfcom.invoice_id);
    const response = await firstValueFrom(
      this.httpService.post(
        `${NFCOM_SERVICE_URL}/nfcom/preparar`,
        { ...payload, numero: Number(nfcom.numero), data_emissao: dataEmissao },
        { timeout: 60000 },
      ),
    );
    const result = response.data;
    if (!result?.xml_assinado || !result?.chave) {
      throw new BadRequestException('Nao foi possivel remontar a NFCom com a data escolhida.');
    }
    const atualizado = await this.dataSource.query(
      `UPDATE \`${schema}\`.nfcoms SET
       chave_acesso = ?, xml_enviado = ?, updated_at = NOW()
       WHERE id = ? AND status = 'pendente_aprovacao'`,
      [result.chave, result.xml_assinado, nfcom.id],
    );
    const linhas = Number(atualizado?.affectedRows ?? atualizado?.[0]?.affectedRows ?? 0);
    if (!linhas) {
      throw new NotFoundException('NFCom nao encontrada ou nao esta pendente de aprovacao');
    }
    return { chave: result.chave as string, xml: result.xml_assinado as string };
  }

  async aprovarETransmitir(slug: string, nfcomId: number, dataEmissao?: string) {
    const schema = this.schema(slug);

    const nfcoms = await this.dataSource.query(
      `SELECT id, invoice_id, contract_id, numero, competencia, ambiente, xml_enviado, chave_acesso
       FROM \`${schema}\`.nfcoms
       WHERE id = ? AND status = 'pendente_aprovacao'`,
      [nfcomId],
    );
    if (!nfcoms[0]) {
      throw new NotFoundException('NFCom nao encontrada ou nao esta pendente de aprovacao');
    }
    const nfcom = nfcoms[0];

    await this.assertPopPermiteNfcom(slug, nfcom.contract_id);

    if (this.notaAtrasada(nfcom.competencia)) {
      if (!dataEmissao) {
        throw new BadRequestException('Selecione o mes e o dia da emissao para a nota atrasada.');
      }
      this.validarDataEmissao(dataEmissao);
      try {
        const reass = await this.reassinarComDataEmissao(slug, nfcom, dataEmissao);
        nfcom.xml_enviado = reass.xml;
        nfcom.chave_acesso = reass.chave;
      } catch (err: any) {
        if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
        throw new BadRequestException(
          `Erro ao atualizar a data de emissao: ${detalheComunicacaoNfcom(err)}`,
        );
      }
    }

    if (!nfcom.xml_enviado?.trim()) {
      throw new BadRequestException('XML assinado nao encontrado para esta NFCom');
    }

    const settings = await this.dataSource.query(
      `SELECT nfcom_cert_senha FROM \`${schema}\`.provider_settings LIMIT 1`,
    );
    const certPath = path.join(getCertsDir(slug), 'nfcom.pfx');
    const certSenha = this.decryptSenha(settings[0]?.nfcom_cert_senha);

    try {
      const response = await firstValueFrom(
        this.httpService.post(
          `${NFCOM_SERVICE_URL}/nfcom/transmitir`,
          {
            xml_assinado: nfcom.xml_enviado,
            ambiente: nfcom.ambiente,
            cert_path: certPath,
            cert_senha: certSenha,
          },
          { timeout: 60000 },
        ),
      );
      const result = response.data;

      if (result.autorizada) {
        const xmlDistribuicao = montarXmlDistribuicaoNfcom(nfcom.xml_enviado, result.xml_retorno);
        await this.dataSource.query(
          `UPDATE \`${schema}\`.nfcoms SET
           status = 'autorizada', chave_acesso = COALESCE(?, chave_acesso), protocolo = ?,
           xml_enviado = ?, xml_retorno = ?, emitida_at = NOW(), updated_at = NOW()
           WHERE id = ?`,
          [result.chave || nfcom.chave_acesso, result.protocolo, xmlDistribuicao, result.xml_retorno, nfcomId],
        );
      } else {
        await this.dataSource.query(
          `UPDATE \`${schema}\`.nfcoms SET
           status = 'rejeitada', erro_codigo = ?, erro_mensagem = ?,
           xml_retorno = ?, updated_at = NOW()
           WHERE id = ?`,
          [result.cstat, result.xmotivo, result.xml_retorno, nfcomId],
        );
      }
      return { ...result, nfcom_id: nfcomId };
    } catch (err: any) {
      throw new BadRequestException(`Erro ao transmitir NFCom: ${err.message}`);
    }
  }

  async aprovarLote(slug: string, ids: number[], dataEmissao?: string) {
    const resultados = {
      total: ids.length,
      autorizadas: 0,
      rejeitadas: 0,
      erros: [] as { nfcom_id: number; erro: string }[],
    };
    for (const id of ids) {
      try {
        const result = await this.aprovarETransmitir(slug, id, dataEmissao);
        if (result.autorizada) resultados.autorizadas++;
        else resultados.rejeitadas++;
      } catch (err: any) {
        resultados.rejeitadas++;
        resultados.erros.push({ nfcom_id: id, erro: err.message });
      }
    }
    return resultados;
  }

  async findPendentesAprovacao(slug: string) {
    const schema = this.schema(slug);
    return this.dataSource.query(
      `SELECT n.id, n.invoice_id, n.contract_id, n.client_id, n.competencia, n.numero, n.serie,
              n.tipo, n.status, n.valor, n.ambiente, n.chave_acesso, n.created_at, n.updated_at,
              c.name AS client_name, c.cpf_cnpj,
              i.status AS invoice_status,
              COALESCE(ct.pop_id, nas.pop_id) AS pop_id, p.name AS pop_name
       FROM \`${schema}\`.nfcoms n
       LEFT JOIN \`${schema}\`.clients c ON c.id = n.client_id
       LEFT JOIN \`${schema}\`.invoices i ON i.id = n.invoice_id
       LEFT JOIN \`${schema}\`.contracts ct ON ct.id = n.contract_id
       LEFT JOIN \`${schema}\`.nas nas ON nas.id = ct.nas_id
       LEFT JOIN \`${schema}\`.pops p ON p.id = COALESCE(ct.pop_id, nas.pop_id)
       WHERE n.status = 'pendente_aprovacao'
       ORDER BY n.created_at ASC`,
    );
  }

  async prepararLote(slug: string, competencia: string) {
    const schema = this.schema(slug);

    await this.logFaturasOmitidasPorPop(slug, competencia);

    const invoices = await this.dataSource.query(
      `SELECT i.id FROM \`${schema}\`.invoices i
       LEFT JOIN \`${schema}\`.clients c ON c.id = i.client_id
       LEFT JOIN \`${schema}\`.contracts ct ON ct.id = i.contract_id
       LEFT JOIN \`${schema}\`.nas n ON n.id = ct.nas_id
       WHERE i.reference_month = ?
         AND i.status != 'cancelled'
         AND c.nfcom_automatica = 1
         ${this.lotePopPermiteFilter(schema)}
         AND NOT EXISTS (
           SELECT 1 FROM \`${schema}\`.nfcoms n
           WHERE n.invoice_id = i.id
             AND n.status IN ('autorizada', 'pendente_aprovacao')
             AND n.tipo = 'normal'
         )`,
      [competencia],
    );

    const [autoRow] = await this.dataSource.query(
      `SELECT nfcom_aprovacao_automatica FROM \`${schema}\`.provider_settings LIMIT 1`,
    );
    const resultados = {
      total: invoices.length,
      preparadas: 0,
      rejeitadas: 0,
      autorizadas: 0,
      aprovacao_automatica: !!autoRow?.nfcom_aprovacao_automatica,
      erros: [] as { invoice_id: number; erro: string }[],
    };

    for (const inv of invoices) {
      try {
        const result = await this.preparar(slug, inv.id);
        if (result.autorizada) {
          resultados.preparadas++;
          resultados.autorizadas++;
        } else if (result.status === 'rejeitada') {
          resultados.rejeitadas++;
          resultados.erros.push({
            invoice_id: inv.id,
            erro: result.xmotivo || result.erro_mensagem || 'Rejeitada pela SEFAZ',
          });
        } else if (result.preparada) {
          resultados.preparadas++;
          if (result.aprovacao_automatica_erro) {
            resultados.erros.push({ invoice_id: inv.id, erro: result.aprovacao_automatica_erro });
          }
        } else {
          resultados.rejeitadas++;
        }
      } catch (err: any) {
        resultados.rejeitadas++;
        resultados.erros.push({ invoice_id: inv.id, erro: err.message });
      }
    }
    return resultados;
  }

  async emitir(slug: string, invoiceId: number) {
    const schema = this.schema(slug);

    const existing = await this.dataSource.query(
      `SELECT id, status FROM \`${schema}\`.nfcoms
       WHERE invoice_id = ? AND status = 'autorizada' AND tipo = 'normal' LIMIT 1`,
      [invoiceId],
    );
    if (existing.length > 0) {
      throw new BadRequestException('Ja existe NFCom autorizada para esta fatura');
    }

    const { invoice, cfg, payload } = await this.coletarDadosEmissao(slug, invoiceId);

    const insert = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.nfcoms
       (invoice_id, contract_id, client_id, competencia, numero, serie, tipo, status, valor, ambiente, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'normal', 'pendente', ?, ?, NOW(), NOW())`,
      [
        invoiceId,
        invoice.contract_id,
        invoice.client_id,
        invoice.reference_month,
        payload.numero,
        cfg.nfcom_serie,
        invoice.valor_fatura,
        cfg.nfcom_ambiente,
      ],
    );
    const nfcomId = insert.insertId;

    try {
      const response = await firstValueFrom(
        this.httpService.post(`${NFCOM_SERVICE_URL}/nfcom/emitir`, payload, { timeout: 60000 }),
      );
      const result = response.data;

      if (result.autorizada) {
        const xmlDistribuicao = montarXmlDistribuicaoNfcom(result.xml_enviado, result.xml_retorno);
        await this.dataSource.query(
          `UPDATE \`${schema}\`.nfcoms SET
           status = 'autorizada', chave_acesso = ?, protocolo = ?,
           xml_enviado = ?, xml_retorno = ?, emitida_at = NOW(), updated_at = NOW()
           WHERE id = ?`,
          [result.chave, result.protocolo, xmlDistribuicao, result.xml_retorno, nfcomId],
        );
      } else {
        await this.dataSource.query(
          `UPDATE \`${schema}\`.nfcoms SET
           status = 'rejeitada', erro_codigo = ?, erro_mensagem = ?,
           xml_enviado = ?, xml_retorno = ?, updated_at = NOW()
           WHERE id = ?`,
          [result.cstat, result.xmotivo, result.xml_enviado, result.xml_retorno, nfcomId],
        );
      }
      return { ...result, nfcom_id: nfcomId };
    } catch (err: any) {
      await this.dataSource.query(
        `UPDATE \`${schema}\`.nfcoms SET status = 'rejeitada', erro_mensagem = ?, updated_at = NOW() WHERE id = ?`,
        [detalheComunicacaoNfcom(err), nfcomId],
      );
      throw new BadRequestException(`Erro ao comunicar com microservico NFCom: ${detalheComunicacaoNfcom(err)}`);
    }
  }

  async emitirLote(slug: string, competencia: string) {
    const schema = this.schema(slug);

    await this.logFaturasOmitidasPorPop(slug, competencia);

    const invoices = await this.dataSource.query(
      `SELECT i.id FROM \`${schema}\`.invoices i
       LEFT JOIN \`${schema}\`.clients c ON c.id = i.client_id
       LEFT JOIN \`${schema}\`.contracts ct ON ct.id = i.contract_id
       LEFT JOIN \`${schema}\`.nas n ON n.id = ct.nas_id
       WHERE i.reference_month = ?
         AND i.status != 'cancelled'
         AND c.nfcom_automatica = 1
         ${this.lotePopPermiteFilter(schema)}
         AND NOT EXISTS (
           SELECT 1 FROM \`${schema}\`.nfcoms n
           WHERE n.invoice_id = i.id AND n.status = 'autorizada' AND n.tipo = 'normal'
         )`,
      [competencia],
    );

    const resultados = { total: invoices.length, autorizadas: 0, rejeitadas: 0, erros: [] as { invoice_id: number; erro: string }[] };

    for (const inv of invoices) {
      try {
        const result = await this.emitir(slug, inv.id);
        if (result.autorizada) resultados.autorizadas++;
        else resultados.rejeitadas++;
      } catch (err: any) {
        resultados.rejeitadas++;
        resultados.erros.push({ invoice_id: inv.id, erro: err.message });
      }
    }
    return resultados;
  }

  private justificativaCancelamento(motivo: string) {
    const texto = `Cancelamento do boleto. ${String(motivo || '').trim()}`.replace(/\s+/g, ' ').trim();
    return (texto.length >= 15 ? texto : 'Cancelamento do boleto').slice(0, 255);
  }

  async cancelarNotasAutorizadasDaFatura(
    slug: string,
    invoiceId: number,
    motivo: string,
  ): Promise<string | null> {
    const schema = this.schema(slug);
    const notas = await this.dataSource.query(
      `SELECT id, numero FROM \`${schema}\`.nfcoms WHERE invoice_id = ? AND status = 'autorizada'`,
      [invoiceId],
    );
    const justificativa = this.justificativaCancelamento(motivo);
    const avisos: string[] = [];
    for (const nota of notas) {
      try {
        await this.cancelar(slug, nota.id, justificativa);
      } catch (err) {
        const msg = this.textoExcecao(err);
        if (this.rejeicaoForaDoPrazo(msg)) {
          avisos.push(`NFCom ${nota.numero}: ${NFCOM_FORA_DO_PRAZO_MSG}`);
          continue;
        }
        throw err;
      }
    }
    return avisos.length ? avisos.join(' ') : null;
  }

  async excluirNotasNaoAutorizadasDaFatura(slug: string, invoiceId: number) {
    const schema = this.schema(slug);
    await this.dataSource.query(
      `DELETE FROM \`${schema}\`.nfcoms
       WHERE invoice_id = ? AND status NOT IN ('autorizada', 'cancelada')`,
      [invoiceId],
    );
  }

  async cancelar(slug: string, nfcomId: number, motivo: string) {
    const schema = this.schema(slug);

    const nfcoms = await this.dataSource.query(
      `SELECT id, ambiente, chave_acesso, protocolo, emitida_at,
        CASE
          WHEN xml_retorno LIKE '%<dhRecbto>%'
          THEN SUBSTRING(xml_retorno, LOCATE('<dhRecbto>', xml_retorno) + 11, 25)
          ELSE NULL
        END AS dh_recbto
       FROM \`${schema}\`.nfcoms
       WHERE id = ? AND status = 'autorizada'`,
      [nfcomId],
    );
    if (!nfcoms[0]) throw new NotFoundException('NFCom nao encontrada ou nao esta autorizada');
    const nfcom = nfcoms[0];
    const autorizadaEm = this.instanteAutorizacao(nfcom.dh_recbto, nfcom.emitida_at);
    if (autorizadaEm && this.autorizacaoForaDoPrazoCancelamento(autorizadaEm)) {
      throw new BadRequestException(NFCOM_FORA_DO_PRAZO_MSG);
    }

    const settings = await this.dataSource.query(
      `SELECT nfcom_cert_senha FROM \`${schema}\`.provider_settings LIMIT 1`,
    );
    const certPath = path.join(getCertsDir(slug), 'nfcom.pfx');
    const certSenha = this.decryptSenha(settings[0]?.nfcom_cert_senha);

    const providers = await this.dataSource.query(
      `SELECT cnpj FROM provix_core.providers WHERE slug = ?`,
      [slug],
    );

    const payload = {
      cert_path: certPath,
      cert_senha: certSenha,
      ambiente: nfcom.ambiente,
      chave_acesso: nfcom.chave_acesso,
      protocolo: nfcom.protocolo,
      motivo,
      cnpj_emitente: providers[0]?.cnpj || '',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(`${NFCOM_SERVICE_URL}/nfcom/cancelar`, payload, { timeout: 30000 }),
      );
      const result = response.data;

      if (result.cancelado) {
        await this.dataSource.query(
          `UPDATE \`${schema}\`.nfcoms SET
           status = 'cancelada', motivo_cancelamento = ?,
           xml_retorno = ?, cancelada_at = NOW(), updated_at = NOW()
           WHERE id = ?`,
          [motivo, result.xml_retorno, nfcomId],
        );
        return result;
      }
      const motivoSefaz = String(result.xmotivo || result.cstat || 'motivo nao informado');
      if (this.rejeicaoForaDoPrazo(motivoSefaz) || String(result.cstat) === '220') {
        throw new BadRequestException(NFCOM_FORA_DO_PRAZO_MSG);
      }
      throw new BadRequestException(`Cancelamento rejeitado pela SEFAZ: ${motivoSefaz}`);
    } catch (err: any) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new BadRequestException(`Erro ao cancelar NFCom: ${err.message}`);
    }
  }

  async downloadXml(slug: string, id: number): Promise<{ buffer: Buffer; filename: string }> {
    const nfcom = await this.findOne(slug, id);
    if (!['autorizada', 'cancelada'].includes(nfcom.status)) {
      throw new BadRequestException('XML disponivel apenas para NFCom autorizada ou cancelada');
    }
    const xml = nfcom.xml_enviado;
    if (!xml?.trim()) {
      throw new BadRequestException('XML da NFCom nao encontrado no registro');
    }
    const chave = (nfcom.chave_acesso || 'nfcom').replace(/\D/g, '');
    const filename = `NFCom-${chave || `${nfcom.numero}-${nfcom.serie}`}.xml`;
    const content = xml.trim().startsWith('<?xml')
      ? xml.trim()
      : `<?xml version="1.0" encoding="UTF-8"?>\n${xml.trim()}`;
    return { buffer: Buffer.from(content, 'utf-8'), filename };
  }

  async downloadXmlsLote(slug: string, competencia: string, res: Response) {
    const schema = this.schema(slug);

    const notas = await this.dataSource.query(
      `SELECT n.id, n.numero, n.chave_acesso, n.xml_enviado, n.xml_retorno, n.status, c.name AS client_name
       FROM \`${schema}\`.nfcoms n
       LEFT JOIN \`${schema}\`.clients c ON c.id = n.client_id
       WHERE n.competencia = ?
         AND n.status IN ('autorizada', 'cancelada')
         AND n.xml_enviado IS NOT NULL
       ORDER BY n.numero ASC`,
      [competencia],
    );

    if (notas.length === 0) {
      throw new BadRequestException('Nenhuma NFCom autorizada encontrada para esta competencia.');
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="NFCom-${competencia}.zip"`);

    const archive = new ZipArchive({ zlib: { level: 9 } });
    archive.pipe(res);

    for (const nota of notas) {
      const xml = montarXmlDistribuicaoNfcom(nota.xml_enviado, nota.xml_retorno);
      if (!xml) continue;
      const content = xml.startsWith('<?xml')
        ? xml
        : `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`;
      const chave = (nota.chave_acesso || '').replace(/\D/g, '');
      const nomeArquivo = `NFCom-${chave || nota.id}.xml`;
      archive.append(content, { name: nomeArquivo });
    }

    await archive.finalize();
  }

  async downloadDanfe(slug: string, id: number): Promise<{ buffer: Buffer; filename: string }> {
    const schema = this.schema(slug);
    const nfcom = await this.findOne(slug, id);
    if (!['autorizada', 'cancelada'].includes(nfcom.status)) {
      throw new BadRequestException('DANFE disponivel apenas para NFCom autorizada ou cancelada');
    }

    const rows = await this.dataSource.query(
      `SELECT
         i.due_date AS invoice_due_date,
         i.boleto_barcode AS invoice_boleto_barcode,
         i.pix_qrcode AS invoice_pix_qrcode,
         c.phone AS client_phone,
         n.contract_id AS contrato_id,
         ps.nfcom_mensagem_contribuinte,
         ps.nfcom_regime,
         ps.nfcom_aliquota_pis,
         ps.nfcom_aliquota_cofins,
         ps.nfcom_inscricao_estadual,
         p.company_name,
         p.trade_name,
         p.cnpj,
         p.phone AS provider_phone,
         p.street AS provider_street,
         p.number AS provider_number,
         p.neighborhood AS provider_neighborhood,
         p.city AS provider_city,
         p.state AS provider_state,
         p.zip_code AS provider_zip,
         p.logo_url
       FROM \`${schema}\`.nfcoms n
       LEFT JOIN \`${schema}\`.invoices i ON i.id = n.invoice_id
       LEFT JOIN \`${schema}\`.clients c ON c.id = n.client_id
       LEFT JOIN \`${schema}\`.provider_settings ps ON ps.id = 1
       LEFT JOIN provix_core.providers p ON p.slug = ?
       WHERE n.id = ?`,
      [slug, id],
    );
    const row = rows[0] || {};

    const providerAddress = [
      [row.provider_street, row.provider_number].filter(Boolean).join(', '),
      row.provider_neighborhood,
    ]
      .filter(Boolean)
      .join(' — ');

    try {
      const pdf = await this.danfeService.generatePdf({
        xml: nfcom.xml_enviado,
        chave: nfcom.chave_acesso || '',
        protocolo: nfcom.protocolo || '',
        ambiente: nfcom.ambiente || 'homologacao',
        status: nfcom.status,
        motivoCancelamento: nfcom.motivo_cancelamento,
        providerName: row.company_name || '',
        providerCnpj: row.cnpj || '',
        providerLogo: this.resolveLogoDataUrl(row.logo_url),
        providerTradeName: row.trade_name || '',
        providerPhone: row.provider_phone || '',
        providerAddress,
        providerStreet: row.provider_street || '',
        providerNumber: row.provider_number || '',
        providerNeighborhood: row.provider_neighborhood || '',
        providerCity: row.provider_city || '',
        providerState: row.provider_state || '',
        providerZip: row.provider_zip || '',
        providerIe: row.nfcom_inscricao_estadual || '',
        clientPhone: row.client_phone || '',
        contratoId: row.contrato_id ? Number(row.contrato_id) : undefined,
        invoiceDueDate: row.invoice_due_date || '',
        invoiceBoletoBarcode: row.invoice_boleto_barcode || '',
        invoicePixQrcode: row.invoice_pix_qrcode || '',
        mensagemContribuinte: row.nfcom_mensagem_contribuinte || '',
        regime: row.nfcom_regime || 'simples',
        aliquotaPis: row.nfcom_aliquota_pis != null ? Number(row.nfcom_aliquota_pis) : undefined,
        aliquotaCofins: row.nfcom_aliquota_cofins != null ? Number(row.nfcom_aliquota_cofins) : undefined,
      });

      const chave = (nfcom.chave_acesso || '').replace(/\D/g, '').slice(-8) || String(nfcom.numero);
      return { buffer: pdf, filename: `DANFE-NFCom-${nfcom.numero}-${nfcom.serie}-${chave}.pdf` };
    } catch (err: any) {
      this.logger.error(`Erro ao gerar DANFE NFCom ${id}: ${err.message}`);
      throw new BadRequestException(`Erro ao gerar DANFE: ${err.message}`);
    }
  }

  private resolveLogoDataUrl(logoUrl?: string | null): string | null {
    if (!logoUrl) return null;
    if (logoUrl.startsWith('data:') || logoUrl.startsWith('http')) return logoUrl;
    const relative = logoUrl.replace(/^\//, '');
    const filePath = path.join(getProvixRoot(), relative);
    if (!fs.existsSync(filePath)) return null;
    const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'png';
    const mime = ext === 'jpg' ? 'jpeg' : ext;
    const b64 = fs.readFileSync(filePath).toString('base64');
    return `data:image/${mime};base64,${b64}`;
  }

  async statusServico(slug: string, ambiente: string) {
    const certPath = path.join(getCertsDir(slug), 'nfcom.pfx');
    if (!fs.existsSync(certPath)) {
      return {
        online: false,
        erro: 'Certificado A1 NFCom nao encontrado. Faca o upload em Configuracoes > NFCom.',
      };
    }
    const settings = await this.dataSource.query(
      `SELECT nfcom_cert_senha FROM \`${this.schema(slug)}\`.provider_settings LIMIT 1`,
    );
    const certSenha = this.decryptSenha(settings[0]?.nfcom_cert_senha);
    if (!certSenha) {
      return {
        online: false,
        erro: 'Senha do certificado A1 nao configurada. Informe a senha ao enviar o .pfx.',
      };
    }
    try {
      const response = await firstValueFrom(
        this.httpService.post(
          `${NFCOM_SERVICE_URL}/nfcom/status`,
          { ambiente, cert_path: certPath, cert_senha: certSenha },
          { timeout: 15000 },
        ),
      );
      return response.data;
    } catch (err: any) {
      const data = err.response?.data;
      if (data && typeof data === 'object') {
        return {
          online: false,
          cstat: data.cstat,
          xmotivo: data.xmotivo,
          erro: data.erro || data.xmotivo || err.message,
        };
      }
      return { online: false, erro: err.message };
    }
  }

  async emissaoAutomaticaMensal(slug: string) {
    const now = new Date();
    const competencia = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    this.logger.log(`[NFCom] Preparacao automatica ${slug} competencia ${competencia}`);
    try {
      const result = await this.prepararLote(slug, competencia);
      this.logger.log(
        result.aprovacao_automatica
          ? `[NFCom] ${slug} — ${result.autorizadas} autorizadas, ${result.preparadas} preparadas, ${result.rejeitadas} rejeitadas (aprovacao automatica)`
          : `[NFCom] ${slug} — ${result.preparadas} preparadas, ${result.rejeitadas} rejeitadas (aguardando aprovacao)`,
      );
      if (result.erros && result.erros.length > 0) {
        this.logger.warn(`[NFCom] ${slug} -- detalhe dos erros:`);
        result.erros.forEach((item) => {
          this.logger.warn(`[NFCom]   fatura=${item.invoice_id ?? '?'}: ${item.erro ?? item}`);
        });
      }
    } catch (err: any) {
      this.logger.error(`[NFCom] Erro preparacao automatica ${slug}: ${err.message}`);
    }
  }

  private decryptSenha(encrypted: string): string {
    if (!encrypted || !encrypted.includes(':')) return encrypted || '';
    try {
      return decrypt(encrypted);
    } catch {
      return encrypted;
    }
  }

  private getCMun(cidade: string, _uf: string): number {
    const tabela: Record<string, number> = {
      Natal: 2408102,
      Mossoró: 2408003,
      Parnamirim: 2403251,
      Caicó: 2402006,
      'Currais Novos': 2403103,
    };
    return tabela[cidade] || 2408102;
  }
}
