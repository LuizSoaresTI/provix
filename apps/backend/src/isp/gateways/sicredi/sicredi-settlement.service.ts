import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { decrypt } from '../../../common/utils/crypto.util';
import { ActivityLogsService } from '../../clients/activity-logs/activity-logs.service';
import { assertValidProviderSlug, getApiBaseUrl, validateWebhookAccount } from '../gateway-webhook.util';
import { SicrediService } from './sicredi.service';
import { SicrediBoletoConsulta } from './sicredi.types';
import {
  AcaoSicredi,
  decidirAcao,
  erroSeguro,
  extrairMovimento,
  extrairNossoNumero,
  mascararUrlWebhook,
  sanitizarHeaders,
  tokensIguais,
} from './sicredi-settlement.util';

@Injectable()
export class SicrediSettlementService {
  private readonly logger = new Logger(SicrediSettlementService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly sicrediService: SicrediService,
    private readonly activityLogsService: ActivityLogsService,
    private readonly moduleRef: ModuleRef,
  ) {}

  async validarAcesso(slug: string, accountId: number, token: string, ip: string): Promise<string> {
    await validateWebhookAccount(this.dataSource, slug, accountId, 'sicredi');
    const esperado = await this.tokenDaConta(slug, accountId);
    if (!tokensIguais(String(token || ''), esperado)) {
      this.logger.warn(`Webhook Sicredi token invalido slug=${slug} conta=${accountId} ip=${ip || '-'}`);
      throw new UnauthorizedException('Token do webhook Sicredi invalido');
    }
    const provider = await assertValidProviderSlug(this.dataSource, slug);
    return provider.slug;
  }

  async registrarEvento(
    slug: string,
    accountId: number,
    token: string,
    body: unknown,
    headers: Record<string, unknown>,
    ip: string,
  ): Promise<{ logId: number; processar: boolean }> {
    const safe = await this.validarAcesso(slug, accountId, token, ip);
    const nossoNumero = extrairNossoNumero(body);
    const headersLimpos = JSON.stringify(sanitizarHeaders(headers));
    const payload = JSON.stringify(body ?? null);
    const result = await this.dataSource.query(
      `
      INSERT INTO \`provix_isp_${safe}\`.gateway_webhook_logs
        (gateway, account_id, raw_payload, headers, processed, attempts, last_error, event_ref)
      VALUES ('sicredi', ?, ?, ?, 0, 0, ?, ?)
    `,
      [accountId, payload, headersLimpos, nossoNumero ? null : 'payload sem nossoNumero', nossoNumero],
    );
    const logId = Number(result?.insertId ?? result?.[0]?.insertId ?? 0);
    return { logId, processar: !!nossoNumero };
  }

  async processarLog(slug: string, logId: number): Promise<void> {
    const provider = await assertValidProviderSlug(this.dataSource, slug);
    const safe = provider.slug;
    const [log] = await this.dataSource.query(
      `
      SELECT id, account_id, event_ref, raw_payload
      FROM \`provix_isp_${safe}\`.gateway_webhook_logs
      WHERE id = ? AND gateway = 'sicredi'
      LIMIT 1
    `,
      [logId],
    );
    if (!log) return;
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${safe}\`.gateway_webhook_logs
      SET attempts = attempts + 1
      WHERE id = ?
    `,
      [logId],
    );
    try {
      const nossoNumero = String(log.event_ref || '');
      if (!/^\d{9}$/.test(nossoNumero)) throw new Error('payload sem nossoNumero');
      let movimento: string | null = null;
      try {
        movimento = extrairMovimento(JSON.parse(String(log.raw_payload || 'null')));
      } catch {
        movimento = null;
      }
      await this.conciliarBoleto(safe, Number(log.account_id), nossoNumero, 'webhook', movimento);
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${safe}\`.gateway_webhook_logs
        SET processed = 1, processed_at = NOW(), last_error = NULL
        WHERE id = ?
      `,
        [logId],
      );
    } catch (err) {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${safe}\`.gateway_webhook_logs
        SET last_error = ?
        WHERE id = ?
      `,
        [erroSeguro(err), logId],
      );
      throw err;
    }
  }

  async conciliarBoleto(
    slug: string,
    accountId: number,
    nossoNumero: string,
    origem: string,
    movimento?: string | null,
  ): Promise<AcaoSicredi> {
    const provider = await assertValidProviderSlug(this.dataSource, slug);
    const safe = provider.slug;
    const fatura = await this.buscarFatura(safe, nossoNumero);
    if (!fatura) throw new Error('nossoNumero sem fatura no Provix');
    const consulta = await this.sicrediService.consultarBoleto(safe, accountId, nossoNumero);
    const reabrir = await this.reabrirEstorno(safe, accountId);
    const desconto = Number(fatura.early_payment_discount || 0);
    const descontoAplicavel = Number.isFinite(desconto) && desconto > 0 ? desconto : 0;
    const valorNominal = descontoAplicavel > 0
      ? Number(fatura.amount || fatura.total || 0)
      : Number(fatura.total || fatura.amount || 0);
    const acao = decidirAcao(
      {
        status: String(fatura.status || ''),
        gateway: String(fatura.gateway || ''),
        valorNominal,
        descontoAplicavel,
      },
      { liquidado: consulta.liquidado, valorPago: consulta.valorPago },
      { reabrirFaturaEstorno: reabrir },
      movimento,
    );
    await this.executarAcao(safe, fatura, consulta, acao, origem, movimento);
    return acao;
  }

  async registrarContrato(
    slug: string,
    accountId: number,
    substituir: boolean | undefined,
    ator: { id?: string; name?: string; email?: string },
  ) {
    const safe = await this.exigirProducao(slug, accountId);
    const url = await this.urlPublica(safe, accountId);
    const contratos = await this.sicrediService.consultarContratosWebhook(safe, accountId);
    const igual = contratos.find((item) => item.url === url);
    if (igual) {
      return { ok: true, acao: 'inalterado', url_mascarada: mascararUrlWebhook(url) };
    }
    const outro = contratos.find((item) => item.url && item.url !== url);
    if (outro && substituir !== true) {
      throw new ConflictException({
        message: 'Ja existe webhook contratado para este beneficiario apontando para outro sistema. Confirme a substituicao.',
        url_atual: mascararUrlWebhook(outro.url),
      });
    }
    if (outro && substituir === true) {
      await this.sicrediService.alterarContratoWebhook(safe, accountId, outro.id, url);
      await this.registrarSubstituicao(safe, ator, outro.id);
      return { ok: true, acao: 'substituido', url_mascarada: mascararUrlWebhook(url) };
    }
    await this.sicrediService.contratarWebhook(safe, accountId, url);
    return { ok: true, acao: 'contratado', url_mascarada: mascararUrlWebhook(url) };
  }

  async monitorar(slug: string, accountId: number) {
    const provider = await assertValidProviderSlug(this.dataSource, slug);
    const safe = provider.slug;
    const [conta] = await this.dataSource.query(
      `
      SELECT id
      FROM \`provix_isp_${safe}\`.gateway_configs
      WHERE id = ? AND gateway = 'sicredi' AND deleted_at IS NULL
      LIMIT 1
    `,
      [accountId],
    );
    if (!conta) throw new BadRequestException('Conta Sicredi nao encontrada');

    const alertas = await this.dataSource.query(
      `
      SELECT
        al.created_at AS data,
        i.id AS invoice_id,
        cl.name AS cliente_nome,
        al.action AS mensagem
      FROM \`provix_isp_${safe}\`.activity_logs al
      INNER JOIN \`provix_isp_${safe}\`.invoices i
        ON al.related_object = CONCAT('Fatura #', i.id)
      LEFT JOIN \`provix_isp_${safe}\`.clients cl ON cl.id = i.client_id
      WHERE i.gateway = 'sicredi'
        AND i.payment_account_id = ?
        AND al.action LIKE '[ALERTA SICREDI]%'
      ORDER BY al.created_at DESC
      LIMIT 50
    `,
      [accountId],
    );

    const [webhooks] = await this.dataSource.query(
      `
      SELECT
        SUM(CASE WHEN created_at >= NOW() - INTERVAL 7 DAY THEN 1 ELSE 0 END) AS recebidos_7d,
        SUM(CASE WHEN created_at >= NOW() - INTERVAL 7 DAY AND processed = 1 THEN 1 ELSE 0 END) AS processados_7d,
        SUM(CASE WHEN processed = 0 THEN 1 ELSE 0 END) AS pendentes,
        SUM(CASE WHEN processed = 0 AND last_error IS NOT NULL AND last_error <> '' THEN 1 ELSE 0 END) AS com_erro,
        MAX(created_at) AS ultimo_recebido_em
      FROM \`provix_isp_${safe}\`.gateway_webhook_logs
      WHERE gateway = 'sicredi' AND account_id = ?
    `,
      [accountId],
    );

    const [baixa] = await this.dataSource.query(
      `
      SELECT MAX(gateway_paid_at) AS ultima_baixa_em
      FROM \`provix_isp_${safe}\`.invoices
      WHERE gateway = 'sicredi' AND payment_account_id = ?
    `,
      [accountId],
    );

    const numero = (valor: unknown) => Number(valor || 0);
    return {
      alertas: (alertas as Array<Record<string, unknown>>).map((row) => ({
        data: row.data,
        invoice_id: Number(row.invoice_id),
        cliente_nome: row.cliente_nome || null,
        mensagem: row.mensagem,
      })),
      webhooks: {
        recebidos_7d: numero(webhooks?.recebidos_7d),
        processados_7d: numero(webhooks?.processados_7d),
        pendentes: numero(webhooks?.pendentes),
        com_erro: numero(webhooks?.com_erro),
        ultimo_recebido_em: webhooks?.ultimo_recebido_em || null,
      },
      conciliacao: {
        ultima_baixa_em: baixa?.ultima_baixa_em || null,
      },
    };
  }

  async statusContrato(slug: string, accountId: number) {
    const safe = await this.exigirProducao(slug, accountId);
    const contratos = await this.sicrediService.consultarContratosWebhook(safe, accountId);
    const atual = contratos.find((item) => item.url) || null;
    if (!atual) return { contratado: false, url_mascarada: null, url_status: null, contrato_status: null };
    return {
      contratado: true,
      url_mascarada: mascararUrlWebhook(atual.url),
      url_status: atual.urlStatus,
      contrato_status: atual.contratoStatus,
    };
  }

  private async executarAcao(
    slug: string,
    fatura: Record<string, any>,
    consulta: SicrediBoletoConsulta,
    acao: AcaoSicredi,
    origem: string,
    movimento?: string | null,
  ): Promise<void> {
    if (acao === 'BAIXAR') {
      const metodo = consulta.situacao.trim().toUpperCase() === 'LIQUIDADO PIX' ? 'pix' : 'boleto';
      const atualizado = await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.invoices SET
          status = 'paid',
          paid_at = ?,
          gateway_paid_at = NOW(),
          payment_method = ?,
          updated_at = NOW()
        WHERE id = ? AND status IN ('pending', 'overdue')
      `,
        [consulta.dataPagamento || null, metodo, fatura.id],
      );
      const affected = Number(atualizado?.affectedRows ?? atualizado?.[0]?.affectedRows ?? 0);
      if (affected !== 1) return;
      await this.registrarBaixa(slug, fatura, consulta, origem);
      await this.desbloquear(slug, fatura);
      return;
    }
    if (acao === 'JA_PAGA' || acao === 'SEM_ACAO') return;
    if (acao === 'ESTORNO_REABRIR') {
      const atualizado = await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.invoices SET
          status = IF(due_date IS NOT NULL AND due_date < CURDATE(), 'overdue', 'pending'),
          paid_at = NULL,
          gateway_paid_at = NULL,
          updated_at = NOW()
        WHERE id = ? AND status = 'paid'
      `,
        [fatura.id],
      );
      const affected = Number(atualizado?.affectedRows ?? atualizado?.[0]?.affectedRows ?? 0);
      if (affected !== 1) return;
      await this.alertar(
        slug,
        fatura,
        '[ALERTA SICREDI] estorno - fatura reaberta automaticamente (opcao do portador)',
        'warn',
      );
      return;
    }
    const texto = this.textoAlerta(acao, consulta, movimento);
    const nivel = acao === 'ESTORNO_ALERTAR' || acao === 'ESTORNO_AMBIGUO' ? 'warn' : 'error';
    await this.alertar(slug, fatura, texto, nivel);
  }

  private textoAlerta(
    acao: AcaoSicredi,
    consulta: SicrediBoletoConsulta,
    movimento?: string | null,
  ): string {
    return [
      `[ALERTA SICREDI] ${acao}`,
      `situacao=${consulta.situacao || '-'}`,
      `valorPago=${consulta.valorPago ?? '-'}`,
      `juros=${consulta.juros ?? '-'}`,
      `multa=${consulta.multa ?? '-'}`,
      `desconto=${consulta.desconto ?? '-'}`,
      `movimento=${movimento || '-'}`,
    ].join(' ');
  }

  private async registrarBaixa(
    slug: string,
    fatura: Record<string, any>,
    consulta: SicrediBoletoConsulta,
    origem: string,
  ): Promise<void> {
    try {
      await this.activityLogsService.log(slug, {
        clientId: fatura.client_id,
        contractId: fatura.contract_id,
        userName: 'Sicredi',
        relatedObject: `Fatura #${fatura.id}`,
        action: [
          'Baixa automatica Sicredi',
          `origem=${origem}`,
          `situacao=${consulta.situacao || '-'}`,
          `valorPago=${consulta.valorPago ?? '-'}`,
          `juros=${consulta.juros ?? '-'}`,
          `multa=${consulta.multa ?? '-'}`,
          `desconto=${consulta.desconto ?? '-'}`,
        ].join(' '),
      });
    } catch (err) {
      this.logger.warn(`Sicredi activity log de baixa falhou fatura=${fatura.id} ${erroSeguro(err)}`);
    }
  }

  private async alertar(
    slug: string,
    fatura: Record<string, any>,
    action: string,
    nivel: 'warn' | 'error',
  ): Promise<void> {
    if (nivel === 'error') this.logger.error(`Sicredi alerta fatura=${fatura.id} ${action}`);
    else this.logger.warn(`Sicredi alerta fatura=${fatura.id} ${action}`);
    try {
      await this.activityLogsService.log(slug, {
        clientId: fatura.client_id,
        contractId: fatura.contract_id,
        userName: 'Sicredi',
        relatedObject: `Fatura #${fatura.id}`,
        action,
      });
    } catch (err) {
      this.logger.warn(`Sicredi activity log de alerta falhou fatura=${fatura.id} ${erroSeguro(err)}`);
    }
  }

  private async desbloquear(slug: string, fatura: Record<string, any>): Promise<void> {
    try {
      if (!fatura.contract_id) return;
      const { ContractsService } = require('../../contracts/contracts.service');
      const contracts = this.moduleRef.get(ContractsService, { strict: false });
      if (!contracts) return;
      await contracts.reactivateIfNoOverdueDebt(slug, fatura.contract_id, {
        userName: 'Sicredi',
        action: `Contrato reativado apos baixa automatica Sicredi — fatura #${fatura.id}`,
      });
    } catch (err) {
      this.logger.warn(`Sicredi desbloqueio falhou fatura=${fatura.id} ${erroSeguro(err)}`);
    }
  }

  private async buscarFatura(slug: string, nossoNumero: string): Promise<Record<string, any> | null> {
    const [fatura] = await this.dataSource.query(
      `
      SELECT
        i.id, i.status, i.amount, i.total, i.due_date, i.gateway,
        i.client_id, i.contract_id, i.payment_account_id,
        sp.early_payment_discount
      FROM \`provix_isp_${slug}\`.invoices i
      LEFT JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      LEFT JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE i.gateway = 'sicredi' AND i.gateway_charge_id = ?
      LIMIT 1
    `,
      [nossoNumero],
    );
    return fatura || null;
  }

  private async reabrirEstorno(slug: string, accountId: number): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `
      SELECT reabrir_fatura_estorno
      FROM \`provix_isp_${slug}\`.gateway_configs
      WHERE id = ? AND gateway = 'sicredi'
      LIMIT 1
    `,
      [accountId],
    );
    return Number(row?.reabrir_fatura_estorno || 0) === 1;
  }

  private async tokenDaConta(slug: string, accountId: number): Promise<string> {
    const provider = await assertValidProviderSlug(this.dataSource, slug);
    const [row] = await this.dataSource.query(
      `
      SELECT sicredi_webhook_token
      FROM \`provix_isp_${provider.slug}\`.gateway_configs
      WHERE id = ? AND gateway = 'sicredi'
      LIMIT 1
    `,
      [accountId],
    );
    if (!row?.sicredi_webhook_token) return '';
    try {
      return decrypt(String(row.sicredi_webhook_token));
    } catch {
      return '';
    }
  }

  private async exigirProducao(slug: string, accountId: number): Promise<string> {
    const provider = await assertValidProviderSlug(this.dataSource, slug);
    const [row] = await this.dataSource.query(
      `
      SELECT id, sandbox
      FROM \`provix_isp_${provider.slug}\`.gateway_configs
      WHERE id = ? AND gateway = 'sicredi' AND active = 1 AND deleted_at IS NULL
      LIMIT 1
    `,
      [accountId],
    );
    if (!row) throw new BadRequestException('Conta Sicredi nao encontrada ou inativa');
    if (Number(row.sandbox) === 1) {
      throw new BadRequestException('Webhook do Sicredi so existe em producao');
    }
    return provider.slug;
  }

  private async urlPublica(slug: string, accountId: number): Promise<string> {
    const token = await this.tokenDaConta(slug, accountId);
    if (!token) throw new BadRequestException('Conta Sicredi sem token de webhook');
    return `${getApiBaseUrl()}/webhooks/sicredi/boleto/${slug}/${accountId}/${token}`;
  }

  private async registrarSubstituicao(
    slug: string,
    ator: { id?: string; name?: string; email?: string },
    contratoId: string,
  ): Promise<void> {
    const quando = new Date().toISOString();
    const quem = ator.name || ator.email || 'Operador';
    try {
      await this.activityLogsService.log(slug, {
        userId: ator.id,
        userName: quem,
        relatedObject: 'Webhook Sicredi',
        action: `Webhook Sicredi substituido em ${quando} por ${quem}. Contrato ${contratoId}.`,
      });
    } catch (err) {
      this.logger.warn(`Sicredi activity log de substituicao falhou ${erroSeguro(err)}`);
    }
  }
}
