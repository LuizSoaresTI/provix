import { BadRequestException, Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { AuthorizedOnusService } from './authorized-onus.service';
import { huaweiAccessProtocol } from './huawei-telnet';
import { oltAccessColumnFlags, oltAccessSelect, oltWanColumnFlags, oltWanSelectList } from './olt-columns';
import {
  buildProvisionScriptPreview,
  huaweiConfigureWanBlockReason,
  HuaweiProvisionData,
  isOntAbsentOnOlt,
  isProvisionFromOltOk,
  isRemoveFromOltOk,
  isResetFromOltOk,
  isServicePortCommandOk,
  isSnAlreadyExistsOutput,
  parseOntInfoBySn,
  parseProvisionedOntId,
  maskPppoePassword,
  parseTemplateGemport,
  trimOltSessionLog,
} from './olt-huawei-scripts';
import { OltParksProfilesService } from './olt-parks-profiles.service';
import { OltTemplatesService } from './olt-templates.service';
import { SaveOnuDto } from './dto/save-onu.dto';
import { SshExecutorService, SshScriptOptions } from './ssh-executor.service';

const DEFAULT_STATUS_SCRIPT = `interface gpon 0/{slot}
display ont optical-info {port} {ont_id}`;

const OLT_SERVICE_URL = process.env.OLT_SERVICE_URL || 'http://127.0.0.1:5000';

// Serial ZTE: 4 caracteres (letras ou numeros) + 8 hexadecimais.
// Ex: ZTEGD1AC84C0 ou DD72E66F7D68 (prefixo de fabricante com digito). Mesma regra do microservico.
const ZTE_SERIAL_RE = /^[A-Za-z0-9]{4}[0-9A-Fa-f]{8}$/;

@Injectable()
export class OnuService {
  private readonly logger = new Logger(OnuService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private sshExecutor: SshExecutorService,
    private httpService: HttpService,
    private oltParksProfilesService: OltParksProfilesService,
    private oltTemplatesService: OltTemplatesService,
    private authorizedOnusService: AuthorizedOnusService,
    private activityLogsService: ActivityLogsService,
  ) {}

  private oltSshOptions(
    olt: Record<string, unknown>,
    script: string,
    timeoutMs = 90000,
    extra?: Pick<SshScriptOptions, 'fallbackOntId' | 'phase2Builder'>,
  ): SshScriptOptions {
    const lower = script.toLowerCase();
    return {
      enablePassword: (olt.enable_password as string) || undefined,
      needEnable: true,
      needConfig:
        lower.includes('interface gpon') ||
        lower.includes('ont add') ||
        lower.includes('ont delete') ||
        lower.includes('ont reset') ||
        lower.includes('ont port') ||
        lower.includes('display ont'),
      timeoutMs,
      protocol: huaweiAccessProtocol(olt.access_protocol),
      ...extra,
    };
  }

  private async oltAccessFragment(slug: string): Promise<string> {
    const access = await oltAccessColumnFlags(this.dataSource, `provix_isp_${slug}`);
    return oltAccessSelect(access.access);
  }

  async findByContract(slug: string, contractId: number | string) {
    const [onu] = await this.dataSource.query(
      `
      SELECT o.*, olt.name AS olt_name, olt.model AS olt_model,
             t.name AS template_name,
             ct.pppoe_username AS pppoe_username,
             CASE
               WHEN ct.pppoe_username IS NOT NULL AND TRIM(ct.pppoe_username) <> ''
                AND ct.pppoe_password IS NOT NULL AND TRIM(ct.pppoe_password) <> ''
               THEN 1 ELSE 0
             END AS pppoe_completo
      FROM \`provix_isp_${slug}\`.contract_onus o
      JOIN \`provix_isp_${slug}\`.olts olt ON olt.id = o.olt_id
      LEFT JOIN \`provix_isp_${slug}\`.olt_templates t ON t.id = o.template_id
      LEFT JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = o.contract_id
      WHERE o.contract_id = ?
      ORDER BY o.created_at DESC LIMIT 1
    `,
      [contractId],
    );
    if (!onu) return null;
    onu.pppoe_completo = Number(onu.pppoe_completo) === 1;
    return onu;
  }

  async saveOnu(slug: string, contractId: number | string, dto: SaveOnuDto & { template_id?: number }) {
    const [existing] = await this.dataSource.query(
      `SELECT id FROM \`provix_isp_${slug}\`.contract_onus WHERE contract_id = ? LIMIT 1`,
      [contractId],
    );

    if (existing) {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.contract_onus SET
          olt_id = ?, template_id = ?, serial_number = ?, onu_type = ?, slot = ?, port = ?,
          ont_id = ?, lineprofile = ?, srvprofile = ?, vlan = ?,
          descricao = ?, updated_at = NOW()
        WHERE contract_id = ?
      `,
        [
          dto.olt_id,
          dto.template_id ?? null,
          dto.serial_number,
          dto.onu_type || null,
          dto.slot ?? 0,
          dto.port,
          dto.ont_id ?? null,
          dto.lineprofile || null,
          dto.srvprofile || null,
          dto.vlan ?? null,
          dto.descricao || null,
          contractId,
        ],
      );
    } else {
      await this.dataSource.query(
        `
        INSERT INTO \`provix_isp_${slug}\`.contract_onus
          (contract_id, olt_id, template_id, serial_number, onu_type, slot, port,
           ont_id, lineprofile, srvprofile, vlan, descricao)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          contractId,
          dto.olt_id,
          dto.template_id ?? null,
          dto.serial_number,
          dto.onu_type || null,
          dto.slot ?? 0,
          dto.port,
          dto.ont_id ?? null,
          dto.lineprofile || null,
          dto.srvprofile || null,
          dto.vlan ?? null,
          dto.descricao || null,
        ],
      );
    }

    return { message: 'Dados da ONU salvos com sucesso' };
  }

  async provision(
    slug: string,
    contractId: number | string,
    templateId: number,
    onuData: Record<string, unknown>,
    userId?: string,
    ipAddress?: string,
    configureWan = false,
  ) {
    const template = await this.oltTemplatesService.findOne(slug, templateId);
    const schema = `provix_isp_${slug}`;
    const wanColumns = await oltWanColumnFlags(this.dataSource, schema);
    const access = await oltAccessColumnFlags(this.dataSource, schema);

    const [olt] = await this.dataSource.query(
      `SELECT id, name, model, ip_address, ssh_port, username, password, enable_password, active,
              default_vlan, default_lineprofile, default_srvprofile, vendor,
              ${oltAccessSelect(access.access)},
              ${oltWanSelectList(wanColumns)}
       FROM \`${schema}\`.olts WHERE id = ? AND active = 1 LIMIT 1`,
      [template.olt_id],
    );
    if (!olt) throw new BadRequestException('OLT nao encontrada');
    this.rejectMonitorOnlyVendor(olt.vendor);

    const resolvedOnuData = this.resolveOnuDataWithOltDefaults(onuData, olt);

    const [contract] = await this.dataSource.query(
      `
      SELECT ct.client_id, ct.pppoe_username, ${configureWan ? 'ct.pppoe_password,' : ''} cl.name AS client_name
      FROM \`${schema}\`.contracts ct
      JOIN \`${schema}\`.clients cl ON cl.id = ct.client_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    if (configureWan) {
      const blocked = huaweiConfigureWanBlockReason(
        olt.vendor || 'huawei',
        contract?.pppoe_username,
        contract?.pppoe_password,
      );
      if (blocked) throw new BadRequestException(blocked);
    }

    if ((olt.vendor || 'huawei') === 'parks') {
      return this.provisionParks(
        slug,
        contractId,
        templateId,
        olt,
        resolvedOnuData,
        contract,
        template,
        userId,
        ipAddress,
      );
    }

    if ((olt.vendor || 'huawei') === 'zte') {
      return this.provisionZte(
        slug,
        contractId,
        templateId,
        olt,
        resolvedOnuData,
        contract,
        template,
        userId,
        ipAddress,
      );
    }

    if ((olt.vendor || 'huawei') === '2flex') {
      return this.provision2flex(
        slug,
        contractId,
        templateId,
        olt,
        resolvedOnuData,
        contract,
        template,
        userId,
        ipAddress,
      );
    }

    const serial = String(resolvedOnuData.serial_number || resolvedOnuData.serial_display || '').trim();
    if (!serial || serial.length < 8) {
      throw new BadRequestException(
        'Serial da ONU invalido ou vazio. Selecione a ONU pelo Autofind antes de provisionar.',
      );
    }

    const lineprofile = String(resolvedOnuData.lineprofile || '').trim();
    const srvprofile = String(resolvedOnuData.srvprofile || '').trim();
    const vlan = resolvedOnuData.vlan != null ? Number(resolvedOnuData.vlan) : null;

    if (!lineprofile || !srvprofile || vlan == null || Number.isNaN(vlan)) {
      throw new BadRequestException(
        'VLAN, Line Profile e Srv Profile sao obrigatorios. Configure os valores padrao na OLT ou informe no formulario.',
      );
    }

    const oltGemport =
      olt.default_gemport != null && olt.default_gemport !== ''
        ? Number(olt.default_gemport)
        : undefined;
    const provisionData: HuaweiProvisionData = {
      slot: Number(resolvedOnuData.slot ?? 0),
      port: Number(resolvedOnuData.port ?? 0),
      ont_id:
        resolvedOnuData.ont_id != null && Number(resolvedOnuData.ont_id) > 0
          ? Number(resolvedOnuData.ont_id)
          : undefined,
      serial_number: serial,
      lineprofile,
      srvprofile,
      vlan,
      pppoe_login: String(contract?.pppoe_username || resolvedOnuData.descricao || ''),
      gemport:
        oltGemport != null && !Number.isNaN(oltGemport)
          ? oltGemport
          : parseTemplateGemport(template.script_provision),
      configure_wan: configureWan,
      pppoe_password: configureWan ? String(contract?.pppoe_password || '') : undefined,
      tr069_profile_id:
        configureWan && olt.tr069_profile_id != null && olt.tr069_profile_id !== ''
          ? Number(olt.tr069_profile_id)
          : null,
      wan_profile_id:
        configureWan && olt.wan_profile_id != null && olt.wan_profile_id !== ''
          ? Number(olt.wan_profile_id)
          : null,
    };
    const maskWan = (text: string | undefined) =>
      maskPppoePassword(text || '', provisionData.pppoe_password);

    const existingOnu = await this.findByContract(slug, contractId);
    const recordOntId =
      existingOnu?.status !== 'removed' && existingOnu?.ont_id != null
        ? Number(existingOnu.ont_id)
        : undefined;
    const knownOntId = provisionData.ont_id ?? recordOntId;

    const sshOpts = {
      enablePassword: (olt.enable_password as string) || undefined,
      fallbackOntId: knownOntId,
      protocol: huaweiAccessProtocol(olt.access_protocol),
    };

    let locationNote = '';
    let sshResult: {
      success: boolean;
      output: string;
      error?: string;
      ontId?: number;
      wanRejected?: boolean;
      wanErrorLine?: string;
    } = await this.sshExecutor.executeProvision(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      provisionData,
      sshOpts,
    );

    if (isSnAlreadyExistsOutput(sshResult.output || '')) {
      sshResult = await this.finishProvisionWhenSerialExists(
        olt,
        provisionData,
        serial,
        sshOpts,
        sshResult,
        (note) => {
          locationNote = note;
        },
      );
    } else if (!sshResult.wanRejected) {
      const phase2Ran = isServicePortCommandOk(sshResult.output || '');
      const ontIdForRetry = parseProvisionedOntId(sshResult.output || '');
      if (ontIdForRetry != null && !phase2Ran) {
        const phase2Result = await this.sshExecutor.executeProvisionPhase2Only(
          olt.ip_address,
          olt.ssh_port,
          olt.username,
          olt.password,
          provisionData,
          ontIdForRetry,
          sshOpts.enablePassword,
          sshOpts.protocol,
        );
        sshResult = {
          success: phase2Result.success,
          output: `${sshResult.output || ''}\n\n--- fase 2 (ONTID ${ontIdForRetry}) ---\n${phase2Result.output || ''}`,
          error: phase2Result.error,
          ontId: ontIdForRetry,
          wanRejected: phase2Result.wanRejected,
          wanErrorLine: phase2Result.wanErrorLine,
        };
      }
    }

    let fullOutput = sshResult.output || '';
    let lastError: string | undefined = sshResult.error;

    let workingOnuData = { ...resolvedOnuData };
    const ontIdFromOlt =
      sshResult.ontId != null
        ? String(sshResult.ontId)
        : fullOutput.match(/ONTID\s*:\s*(\d+)/i)?.[1];
    if (ontIdFromOlt) {
      workingOnuData.ont_id = parseInt(ontIdFromOlt, 10);
    } else if (knownOntId != null && !isSnAlreadyExistsOutput(fullOutput)) {
      workingOnuData.ont_id = knownOntId;
    }

    const scriptPreview = buildProvisionScriptPreview(
      provisionData,
      workingOnuData.ont_id != null ? Number(workingOnuData.ont_id) : 0,
    );

    const parsedOntId = ontIdFromOlt ? parseInt(ontIdFromOlt, 10) : workingOnuData.ont_id;

    const provisionSucceeded =
      parsedOntId != null && isProvisionFromOltOk(fullOutput);

    const result = {
      success: provisionSucceeded,
      output: maskWan(fullOutput),
      error: provisionSucceeded ? undefined : maskWan(lastError),
    };

    if (sshResult.wanRejected) {
      const ontId = parsedOntId != null ? Number(parsedOntId) : knownOntId;
      let removeOk = false;
      let removeOutput = '';
      if (ontId != null && ontId > 0) {
        try {
          const removed = await this.sshExecutor.executeRemove(
            olt.ip_address,
            olt.ssh_port,
            olt.username,
            olt.password,
            { slot: provisionData.slot, port: provisionData.port, ont_id: ontId },
            sshOpts.enablePassword,
            sshOpts.protocol,
          );
          removeOutput = removed.output || '';
          removeOk = isRemoveFromOltOk(removeOutput, removed.success);
        } catch (error: any) {
          removeOutput = error?.message || 'Falha ao remover a ONU';
        }
      }
      const line = maskWan(sshResult.wanErrorLine || 'Failure');
      const message = removeOk
        ? `A OLT rejeitou a configuração da WAN. A ONU foi removida da OLT. Resposta da OLT: ${line}`
        : `A OLT rejeitou a configuração da WAN e a remoção automática falhou. Remova a ONU manualmente na OLT. Resposta da OLT: ${line}`;
      const maskedLog = trimOltSessionLog(maskWan(`${fullOutput}\n${removeOutput}`));
      await this.saveOnu(slug, contractId, {
        olt_id: olt.id,
        template_id: templateId,
        serial_number: String(resolvedOnuData.serial_number || ''),
        slot: Number(resolvedOnuData.slot ?? 0),
        port: Number(resolvedOnuData.port ?? 0),
        ont_id: ontId != null ? Number(ontId) : undefined,
        lineprofile: resolvedOnuData.lineprofile ? String(resolvedOnuData.lineprofile) : undefined,
        srvprofile: resolvedOnuData.srvprofile ? String(resolvedOnuData.srvprofile) : undefined,
        vlan: resolvedOnuData.vlan != null ? Number(resolvedOnuData.vlan) : undefined,
        descricao: resolvedOnuData.descricao ? String(resolvedOnuData.descricao) : undefined,
      });
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.contract_onus SET
          status = 'error', provision_log = ?, updated_at = NOW()
        WHERE contract_id = ?
      `,
        [maskedLog, contractId],
      );
      await this.activityLogsService.log(slug, {
        clientId: contract?.client_id,
        contractId,
        application: 'provix',
        userId,
        relatedObject: `ONU ${resolvedOnuData.serial_number}`,
        action: maskWan(
          `Configurar WAN rejeitado pela OLT (${line}). ${removeOk ? 'ONU removida automaticamente.' : 'Remocao automatica falhou.'} ${removeOutput}`,
        ),
        ipAddress,
      });
      throw new UnprocessableEntityException(message);
    }

    await this.saveOnu(slug, contractId, {
      olt_id: olt.id,
      template_id: templateId,
      serial_number: String(resolvedOnuData.serial_number || ''),
      slot: Number(resolvedOnuData.slot ?? 0),
      port: Number(resolvedOnuData.port ?? 0),
      ont_id: parsedOntId != null ? Number(parsedOntId) : undefined,
      lineprofile: resolvedOnuData.lineprofile ? String(resolvedOnuData.lineprofile) : undefined,
      srvprofile: resolvedOnuData.srvprofile ? String(resolvedOnuData.srvprofile) : undefined,
      vlan: resolvedOnuData.vlan != null ? Number(resolvedOnuData.vlan) : undefined,
      descricao: resolvedOnuData.descricao ? String(resolvedOnuData.descricao) : undefined,
    });

    const newStatus = provisionSucceeded ? 'provisioned' : 'error';
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, trimOltSessionLog(maskWan(result.output || '')), contractId],
    );

    await this.activityLogsService.log(slug, {
      clientId: contract?.client_id,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `ONU ${resolvedOnuData.serial_number}`,
      action: maskWan(provisionSucceeded
          ? `ONU ${resolvedOnuData.serial_number} provisionada via template ${template.name}${ontIdFromOlt ? ` (ONTID ${ontIdFromOlt})` : ''}${locationNote}`
          : `Erro ao provisionar ONU ${resolvedOnuData.serial_number}: ${lastError || 'comandos incompletos na OLT'}`),
      ipAddress,
    });

    if (provisionSucceeded) {
      await this.authorizedOnusService.register(slug, {
        olt_id: olt.id,
        contract_id: Number(contractId),
        sn_onu: String(resolvedOnuData.serial_number || ''),
        vlan: workingOnuData.vlan != null ? Number(workingOnuData.vlan) : undefined,
        slot: workingOnuData.slot != null ? Number(workingOnuData.slot) : undefined,
        port: workingOnuData.port != null ? Number(workingOnuData.port) : undefined,
        ont_id: parsedOntId != null ? Number(parsedOntId) : undefined,
        lineprofile: workingOnuData.lineprofile ? String(workingOnuData.lineprofile) : undefined,
        srvprofile: workingOnuData.srvprofile ? String(workingOnuData.srvprofile) : undefined,
        template_id: templateId,
        template_name: template.name,
      });
    }

    return {
      success: provisionSucceeded,
      status: newStatus,
      message: provisionSucceeded
        ? `ONU ${serial} liberada com sucesso na OLT (ONTID ${parsedOntId}, VLAN ${provisionData.vlan}).${locationNote}`
        : `Falha ao liberar ONU ${serial} na OLT. ${lastError || 'Verifique o log da operacao.'}`,
      ont_id: parsedOntId != null ? Number(parsedOntId) : null,
      template_used: template.name,
      script_executed: maskWan(scriptPreview),
      output: result.output,
      error: provisionSucceeded ? undefined : maskWan(lastError),
    };
  }

  private async finishProvisionWhenSerialExists(
    olt: Record<string, any>,
    provisionData: HuaweiProvisionData,
    serial: string,
    sshOpts: SshScriptOptions,
    sshResult: {
      success: boolean;
      output: string;
      error?: string;
      ontId?: number;
      wanRejected?: boolean;
      wanErrorLine?: string;
    },
    setLocationNote: (note: string) => void,
  ) {
    const lookup = await this.sshExecutor.executeDisplayOntBySn(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      serial,
      sshOpts.enablePassword,
      sshOpts.protocol,
    );
    const located = parseOntInfoBySn(lookup.output || '');
    const lookupLog = `\n\n--- consulta por serial ---\n${lookup.output || ''}`;
    const baseOutput = `${sshResult.output || ''}${lookupLog}`;

    if (!located) {
      return {
        ...sshResult,
        success: false,
        output: baseOutput,
        error: `A OLT informou que o serial ${serial} ja existe, mas a consulta por serial nao devolveu a porta.`,
      };
    }

    if (located.slot === provisionData.slot && located.port === provisionData.port) {
      provisionData.ont_id = located.ont_id;
      const phase2Result = await this.sshExecutor.executeProvisionPhase2Only(
        olt.ip_address,
        olt.ssh_port,
        olt.username,
        olt.password,
        provisionData,
        located.ont_id,
        sshOpts.enablePassword,
        sshOpts.protocol,
      );
      return {
        success: phase2Result.success,
        output: `${baseOutput}\n\n--- fase 2 (serial ja na porta 0/${located.slot}/${located.port}, ONTID ${located.ont_id}) ---\n${phase2Result.output || ''}`,
        error: phase2Result.error,
        ontId: located.ont_id,
        wanRejected: phase2Result.wanRejected,
        wanErrorLine: phase2Result.wanErrorLine,
      };
    }

    const removed = await this.sshExecutor.executeRemove(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      { slot: located.slot, port: located.port, ont_id: located.ont_id },
      sshOpts.enablePassword,
      sshOpts.protocol,
    );
    const removeLog = `\n\n--- remocao da porta anterior 0/${located.slot}/${located.port} ONT ${located.ont_id} ---\n${removed.output || ''}`;
    if (!isRemoveFromOltOk(removed.output || '', removed.success)) {
      return {
        success: false,
        output: `${baseOutput}${removeLog}`,
        error: `O serial ${serial} ja esta em 0/${located.slot}/${located.port} ONT ${located.ont_id} e nao foi possivel remover de la.`,
      };
    }

    const again = await this.sshExecutor.executeProvision(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      provisionData,
      { ...sshOpts, fallbackOntId: undefined },
    );
    const addedId = again.ontId ?? parseProvisionedOntId(again.output || '');
    if (addedId != null) {
      setLocationNote(
        ` O serial estava em 0/${located.slot}/${located.port} ONT ${located.ont_id} e foi liberado em 0/${provisionData.slot}/${provisionData.port}.`,
      );
    }
    return {
      success: again.success,
      output: `${baseOutput}${removeLog}\n\n--- nova liberacao ---\n${again.output || ''}`,
      error: again.success
        ? again.error
        : `O serial foi removido de 0/${located.slot}/${located.port} ONT ${located.ont_id}, mas a nova liberacao em 0/${provisionData.slot}/${provisionData.port} falhou. ${again.error || ''}`.trim(),
      ontId: addedId ?? undefined,
      wanRejected: again.wanRejected,
      wanErrorLine: again.wanErrorLine,
    };
  }

  private resolveOnuDataWithOltDefaults(
    onuData: Record<string, unknown>,
    olt: Record<string, unknown>,
  ): Record<string, unknown> {
    const hasVlan = onuData.vlan != null && onuData.vlan !== '';
    const hasLineprofile =
      onuData.lineprofile != null && String(onuData.lineprofile).trim() !== '';
    const hasSrvprofile =
      onuData.srvprofile != null && String(onuData.srvprofile).trim() !== '';

    return {
      ...onuData,
      vlan: hasVlan ? onuData.vlan : olt.default_vlan ?? onuData.vlan,
      lineprofile: hasLineprofile
        ? onuData.lineprofile
        : olt.default_lineprofile ?? onuData.lineprofile,
      srvprofile: hasSrvprofile
        ? onuData.srvprofile
        : olt.default_srvprofile ?? onuData.srvprofile,
    };
  }

  private async callOltService<T>(
    path: string,
    payload: Record<string, unknown>,
    timeoutMs = 120000,
  ): Promise<T> {
    try {
      const response = await firstValueFrom(
        this.httpService.post(`${OLT_SERVICE_URL}${path}`, payload, { timeout: timeoutMs }),
      );
      return response.data as T;
    } catch (error: any) {
      if (error?.response?.data?.error) {
        throw new BadRequestException(String(error.response.data.error));
      }
      if (error?.code === 'ECONNREFUSED' || error?.code === 'ETIMEDOUT') {
        throw new BadRequestException(
          `Microservico OLT indisponivel (${OLT_SERVICE_URL}). Verifique se olt-service esta em execucao.`,
        );
      }
      throw new BadRequestException(
        error?.message || 'Falha de comunicacao com o microservico OLT',
      );
    }
  }

  private async provisionParks(
    slug: string,
    contractId: number | string,
    templateId: number,
    olt: Record<string, unknown>,
    resolvedOnuData: Record<string, unknown>,
    contract: Record<string, unknown> | undefined,
    template: Record<string, unknown>,
    userId?: string,
    ipAddress?: string,
  ) {
    const serial = String(resolvedOnuData.serial_number || resolvedOnuData.serial_display || '').trim();
    if (!serial || serial.length < 8) {
      throw new BadRequestException(
        'Serial da ONU invalido ou vazio. Informe o serial antes de provisionar.',
      );
    }

    const gponPort = Number(resolvedOnuData.port ?? 0);
    if (!gponPort || gponPort < 1) {
      throw new BadRequestException('Porta GPON e obrigatoria para provisionamento Parks');
    }

    const modeRaw = String(resolvedOnuData.mode || 'bridge').trim().toLowerCase();
    if (modeRaw !== 'bridge' && modeRaw !== 'router') {
      throw new BadRequestException('mode deve ser bridge ou router para OLT Parks');
    }
    const mode = modeRaw as 'bridge' | 'router';

    const profile = await this.oltParksProfilesService.findProfileForProvision(
      slug,
      Number(olt.id),
      gponPort,
      mode,
    );
    if (!profile) {
      throw new BadRequestException(
        `Nenhum perfil Parks configurado para a porta gpon1/${gponPort} em modo ${mode}. Configure em OLT > Perfis Parks.`,
      );
    }

    const alias = String(
      resolvedOnuData.descricao || contract?.pppoe_username || contract?.client_name || serial,
    ).trim();

    const payload: Record<string, unknown> = {
      vendor: 'parks',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      gpon_port: gponPort,
      serial_number: serial,
      alias,
      flow_profile: profile.flow_profile,
      mode,
    };
    if (mode === 'bridge') {
      payload.vlan_translation_profile = profile.vlan_translation_profile;
    }

    const serviceResult = await this.callOltService<{
      success: boolean;
      output: string;
      error?: string;
    }>('/provision', payload);

    const fullOutput = serviceResult.output || '';
    const lastError = serviceResult.error;
    const provisionSucceeded = serviceResult.success === true;

    await this.saveOnu(slug, contractId, {
      olt_id: Number(olt.id),
      template_id: templateId,
      serial_number: serial,
      slot: Number(resolvedOnuData.slot ?? 0),
      port: gponPort,
      vlan: profile.vlan != null ? Number(profile.vlan) : undefined,
      descricao: alias,
    });

    const newStatus = provisionSucceeded ? 'provisioned' : 'error';
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, trimOltSessionLog(fullOutput), contractId],
    );

    await this.activityLogsService.log(slug, {
      clientId: contract?.client_id as number | string | undefined,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `ONU ${serial}`,
      action: provisionSucceeded
        ? `ONU ${serial} provisionada na OLT Parks via template ${template.name}`
        : `Erro ao provisionar ONU ${serial} na OLT Parks: ${lastError || 'falha no microservico'}`,
      ipAddress,
    });

    if (provisionSucceeded) {
      await this.authorizedOnusService.register(slug, {
        olt_id: Number(olt.id),
        contract_id: Number(contractId),
        sn_onu: serial,
        vlan: profile.vlan != null ? Number(profile.vlan) : undefined,
        slot: resolvedOnuData.slot != null ? Number(resolvedOnuData.slot) : undefined,
        port: gponPort,
        template_id: templateId,
        template_name: String(template.name || ''),
      });
    }

    return {
      success: provisionSucceeded,
      status: newStatus,
      message: provisionSucceeded
        ? `ONU ${serial} liberada com sucesso na OLT Parks (porta gpon1/${gponPort}, modo ${mode}).`
        : `Falha ao liberar ONU ${serial} na OLT Parks. ${lastError || 'Verifique o log da operacao.'}`,
      ont_id: null,
      template_used: template.name,
      script_executed: null,
      output: fullOutput,
      error: provisionSucceeded ? undefined : lastError,
    };
  }

  private async provisionZte(
    slug: string,
    contractId: number | string,
    templateId: number,
    olt: Record<string, unknown>,
    resolvedOnuData: Record<string, unknown>,
    contract: Record<string, unknown> | undefined,
    template: Record<string, unknown>,
    userId?: string,
    ipAddress?: string,
  ) {
    const serial = String(resolvedOnuData.serial_number || resolvedOnuData.serial_display || '').trim();
    if (!ZTE_SERIAL_RE.test(serial)) {
      throw new BadRequestException(
        `Serial ZTE invalido: "${serial}". Formato esperado: 4 caracteres (letras ou numeros) + 8 hexadecimais (ex: ZTEGD1AC84C0 ou DD72E66F7D68).`,
      );
    }

    const onuType = String(resolvedOnuData.onu_type || '').trim();
    if (!onuType) {
      throw new BadRequestException('Tipo de ONU obrigatorio para provisionamento ZTE');
    }

    const slot = Number(resolvedOnuData.slot ?? 0);
    const ponPort = Number(resolvedOnuData.port ?? 0);
    if (!ponPort || ponPort < 1) {
      throw new BadRequestException('Porta PON e obrigatoria para provisionamento ZTE');
    }

    const onuId =
      resolvedOnuData.ont_id != null && Number(resolvedOnuData.ont_id) > 0
        ? Number(resolvedOnuData.ont_id)
        : null;
    if (onuId == null) {
      throw new BadRequestException('ONU ID (ont_id) e obrigatorio para provisionamento ZTE');
    }

    const vlan = resolvedOnuData.vlan != null ? Number(resolvedOnuData.vlan) : null;
    if (vlan == null || Number.isNaN(vlan)) {
      throw new BadRequestException('VLAN e obrigatoria para provisionamento ZTE.');
    }

    const pppoeLogin = String(contract?.pppoe_username || '').trim();
    if (!pppoeLogin) {
      throw new BadRequestException(
        'Login PPPoE do contrato e obrigatorio para provisionamento ZTE (comando name na OLT).',
      );
    }

    const payload: Record<string, unknown> = {
      vendor: 'zte',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      slot,
      pon_port: ponPort,
      onu_id: onuId,
      onu_type: onuType,
      serial_number: serial,
      name: pppoeLogin,
      vlan,
    };

    const serviceResult = await this.callOltService<{
      success: boolean;
      output: string;
      error?: string;
    }>('/provision', payload, 300000);

    const fullOutput = serviceResult.output || '';
    const lastError = serviceResult.error;
    const provisionSucceeded = serviceResult.success === true;

    await this.saveOnu(slug, contractId, {
      olt_id: Number(olt.id),
      template_id: templateId,
      serial_number: serial,
      onu_type: onuType,
      slot,
      port: ponPort,
      ont_id: onuId,
      lineprofile: '1G-PON',
      srvprofile: null,
      vlan,
      descricao: pppoeLogin,
    });

    const newStatus = provisionSucceeded ? 'provisioned' : 'error';
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, trimOltSessionLog(fullOutput), contractId],
    );

    try {
      await this.activityLogsService.log(slug, {
        clientId: contract?.client_id as number | string | undefined,
        contractId,
        application: 'provix',
        userId,
        relatedObject: `ONU ${serial}`,
        action: provisionSucceeded
          ? `ONU ${serial} (${onuType}) provisionada na OLT ZTE ${olt.name} (ONU ${onuId})`
          : `Erro ao provisionar ONU ${serial} na OLT ZTE: ${lastError || 'falha no microservico'}`,
        ipAddress,
      });
    } catch (logErr) {
      this.logger.error(`Falha ao registrar log de provisionamento ZTE: ${(logErr as Error).message}`);
    }

    if (provisionSucceeded) {
      await this.authorizedOnusService.register(slug, {
        olt_id: Number(olt.id),
        contract_id: Number(contractId),
        sn_onu: serial,
        onu_type: onuType,
        vlan,
        slot,
        port: ponPort,
        ont_id: onuId,
        lineprofile: '1G-PON',
        srvprofile: undefined,
        template_id: templateId,
        template_name: String(template.name || ''),
      });
    }

    return {
      success: provisionSucceeded,
      status: newStatus,
      message: provisionSucceeded
        ? `ONU ${serial} liberada com sucesso na OLT ZTE ${olt.name} (ONU ${onuId}, VLAN ${vlan}).`
        : `Falha ao liberar ONU ${serial} na OLT ZTE. ${lastError || 'Verifique o log da operacao.'}`,
      ont_id: onuId,
      template_used: template.name,
      script_executed: null,
      output: fullOutput,
      error: provisionSucceeded ? undefined : lastError,
    };
  }

  /** Converte script do template (com sleep=N) em lista de linhas para o microservico. */
  private splitTemplateCommands(script: string): string[] {
    return String(script || '')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'));
  }

  private ensure2flexConfigMode(commands: string[]): string[] {
    const hasConf = commands.some((c) =>
      /^(conf(igure)?(\s+t(erminal)?)?)$/i.test(c.trim()),
    );
    if (hasConf) return commands;
    return ['conf t', ...commands];
  }

  private async provision2flex(
    slug: string,
    contractId: number | string,
    templateId: number,
    olt: Record<string, unknown>,
    resolvedOnuData: Record<string, unknown>,
    contract: Record<string, unknown> | undefined,
    template: Record<string, unknown>,
    userId?: string,
    ipAddress?: string,
  ) {
    const serial = String(resolvedOnuData.serial_number || resolvedOnuData.serial_display || '').trim();
    if (!serial || serial.length < 8) {
      throw new BadRequestException(
        'Serial da ONU invalido ou vazio. Selecione a ONU pelo Autofind antes de provisionar.',
      );
    }

    const ponPort = Number(resolvedOnuData.port ?? 0);
    if (!ponPort || ponPort < 1) {
      throw new BadRequestException('Porta PON e obrigatoria para provisionamento 2Flex');
    }

    const onuId =
      resolvedOnuData.ont_id != null && Number(resolvedOnuData.ont_id) > 0
        ? Number(resolvedOnuData.ont_id)
        : 0;
    if (!onuId) {
      throw new BadRequestException(
        'ONU ID (ont_id) e obrigatorio para provisionamento 2Flex (proximo ID livre da porta).',
      );
    }

    const scriptRaw = String(template.script_provision || '').trim();
    if (!scriptRaw) {
      throw new BadRequestException(
        'Template 2Flex sem script_provision. Cadastre o script em Configuracoes → OLTs → Templates.',
      );
    }

    const filled = this.oltTemplatesService.fillTemplate(scriptRaw, resolvedOnuData, contract);
    const unreplaced = this.oltTemplatesService.validateFilledScript(filled);
    if (unreplaced) {
      throw new BadRequestException(
        `Template 2Flex com placeholders nao preenchidos: ${unreplaced}`,
      );
    }

    const commands = this.ensure2flexConfigMode(this.splitTemplateCommands(filled));
    const payload: Record<string, unknown> = {
      vendor: '2flex',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      enable_password: olt.enable_password || undefined,
      commands,
    };

    const serviceResult = await this.callOltService<{
      success: boolean;
      output: string;
      error?: string;
    }>('/provision', payload, 300000);

    const fullOutput = serviceResult.output || '';
    const lastError = serviceResult.error;
    const provisionSucceeded = serviceResult.success === true;

    await this.saveOnu(slug, contractId, {
      olt_id: Number(olt.id),
      template_id: templateId,
      serial_number: serial,
      slot: Number(resolvedOnuData.slot ?? 0),
      port: ponPort,
      ont_id: onuId,
      lineprofile: String(resolvedOnuData.lineprofile || '') || undefined,
      srvprofile: String(resolvedOnuData.srvprofile || '') || undefined,
      vlan: resolvedOnuData.vlan != null ? Number(resolvedOnuData.vlan) : undefined,
      descricao: String(
        resolvedOnuData.descricao || contract?.pppoe_username || contract?.client_name || '',
      ).trim() || undefined,
    });

    const newStatus = provisionSucceeded ? 'provisioned' : 'error';
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, trimOltSessionLog(fullOutput), contractId],
    );

    await this.activityLogsService.log(slug, {
      clientId: contract?.client_id as number | string | undefined,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `ONU ${serial}`,
      action: provisionSucceeded
        ? `ONU ${serial} provisionada na OLT 2Flex ${olt.name} (ONU ${onuId}) via template ${template.name}`
        : `Erro ao provisionar ONU ${serial} na OLT 2Flex: ${lastError || 'falha no microservico'}`,
      ipAddress,
    });

    if (provisionSucceeded) {
      await this.authorizedOnusService.register(slug, {
        olt_id: Number(olt.id),
        contract_id: Number(contractId),
        sn_onu: serial,
        vlan: resolvedOnuData.vlan != null ? Number(resolvedOnuData.vlan) : undefined,
        slot: resolvedOnuData.slot != null ? Number(resolvedOnuData.slot) : undefined,
        port: ponPort,
        ont_id: onuId,
        template_id: templateId,
        template_name: String(template.name || ''),
      });
    }

    return {
      success: provisionSucceeded,
      status: newStatus,
      message: provisionSucceeded
        ? `ONU ${serial} liberada com sucesso na OLT 2Flex ${olt.name} (porta 0/${ponPort}, ONU ${onuId}).`
        : `Falha ao liberar ONU ${serial} na OLT 2Flex. ${lastError || 'Verifique o log da operacao.'}`,
      ont_id: onuId,
      template_used: template.name,
      script_executed: commands.join('\n'),
      output: fullOutput,
      error: provisionSucceeded ? undefined : lastError,
    };
  }

  private async remove2flex(
    slug: string,
    contractId: number | string,
    onu: Record<string, unknown>,
    olt: Record<string, unknown>,
    contract: Record<string, unknown> | undefined,
    userId?: string,
    ipAddress?: string,
  ) {
    const ponPort = Number(onu.port ?? 0);
    if (!ponPort || ponPort < 1) {
      throw new BadRequestException('Porta PON nao informada para remocao 2Flex');
    }
    if (onu.ont_id == null || Number(onu.ont_id) < 1) {
      throw new BadRequestException('ONU ID (ont_id) nao informado — impossivel remover da OLT 2Flex');
    }

    const onuId = Number(onu.ont_id);
    const serial = String(onu.serial_number || '').trim();

    let scriptRaw = '';
    if (onu.template_id != null) {
      try {
        const template = await this.oltTemplatesService.findOne(slug, Number(onu.template_id));
        scriptRaw = String(template.script_remove || '').trim();
      } catch {
        scriptRaw = '';
      }
    }
    if (!scriptRaw) {
      scriptRaw = [
        'conf t',
        'interface gpon 0/{pon}',
        'onu delete {onu}',
        'exit',
      ].join('\n');
    }

    const filled = this.oltTemplatesService.fillTemplate(scriptRaw, {
      port: ponPort,
      slot: Number(onu.slot ?? 0),
      ont_id: onuId,
      serial_number: serial,
    }, contract);
    const commands = this.ensure2flexConfigMode(this.splitTemplateCommands(filled));

    const payload: Record<string, unknown> = {
      vendor: '2flex',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      enable_password: olt.enable_password || undefined,
      commands,
    };

    const serviceResult = await this.callOltService<{
      success: boolean;
      output: string;
      error?: string;
    }>('/remove', payload, 180000);

    const removedFromOlt = serviceResult.success === true;
    const newStatus = removedFromOlt ? 'removed' : 'error';

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, trimOltSessionLog(serviceResult.output || ''), contractId],
    );

    await this.activityLogsService.log(slug, {
      clientId: contract?.client_id as number | string | undefined,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `ONU ${serial || onuId}`,
      action: removedFromOlt
        ? `ONU ${serial || onuId} removida da OLT 2Flex ${olt.name}`
        : `Erro ao remover ONU ${serial || onuId} na OLT 2Flex: ${serviceResult.error || 'falha no microservico'}`,
      ipAddress,
    });

    if (removedFromOlt && serial) {
      const [authOnu] = await this.dataSource.query(
        `
        SELECT id FROM \`provix_isp_${slug}\`.authorized_onus
        WHERE sn_onu = ? AND status = 'active' LIMIT 1
      `,
        [serial],
      );
      if (authOnu) {
        await this.authorizedOnusService.remove(slug, authOnu.id);
      }
    }

    return {
      success: removedFromOlt,
      status: newStatus,
      removed_from_olt: removedFromOlt,
      message: removedFromOlt
        ? `ONU ${serial || onuId} removida com sucesso da OLT 2Flex ${olt.name}.`
        : `Falha ao remover ONU ${serial || onuId} da OLT 2Flex. ${serviceResult.error || 'Verifique o log.'}`,
      output: serviceResult.output,
      error: removedFromOlt ? undefined : serviceResult.error,
    };
  }

  private async removeParks(
    slug: string,
    contractId: number | string,
    onu: Record<string, unknown>,
    olt: Record<string, unknown>,
    contract: Record<string, unknown> | undefined,
    userId?: string,
    ipAddress?: string,
    fiberDisconnectedConfirmed?: boolean,
  ) {
    if (fiberDisconnectedConfirmed !== true) {
      throw new BadRequestException(
        'Confirmacao de desconexao fisica da fibra e obrigatoria antes de remover uma ONU na Parks.',
      );
    }

    const gponPort = Number(onu.port ?? 0);
    if (!gponPort || gponPort < 1) {
      throw new BadRequestException('Porta GPON nao informada para remocao Parks');
    }

    const payload = {
      vendor: 'parks',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      gpon_port: gponPort,
      serial_number: String(onu.serial_number || ''),
      fiber_disconnected_confirmed: true,
    };

    const serviceResult = await this.callOltService<{
      success: boolean;
      output: string;
      error?: string;
    }>('/remove', payload);

    const removedFromOlt = serviceResult.success === true;
    const newStatus = removedFromOlt ? 'removed' : 'error';

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, trimOltSessionLog(serviceResult.output || ''), contractId],
    );

    await this.activityLogsService.log(slug, {
      clientId: contract?.client_id as number | string | undefined,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `ONU ${onu.serial_number}`,
      action: removedFromOlt
        ? `ONU ${onu.serial_number} removida da OLT Parks ${olt.name}`
        : `Erro ao remover ONU ${onu.serial_number} na OLT Parks: ${serviceResult.error || 'falha no microservico'}`,
      ipAddress,
    });

    if (removedFromOlt) {
      const [authOnu] = await this.dataSource.query(
        `
        SELECT id FROM \`provix_isp_${slug}\`.authorized_onus
        WHERE sn_onu = ? AND status = 'active' LIMIT 1
      `,
        [onu.serial_number],
      );

      if (authOnu) {
        await this.authorizedOnusService.remove(slug, authOnu.id);
      }
    }

    return {
      success: removedFromOlt,
      status: newStatus,
      removed_from_olt: removedFromOlt,
      message: removedFromOlt
        ? `ONU ${onu.serial_number} removida com sucesso da OLT Parks ${olt.name}.`
        : `Falha ao remover ONU ${onu.serial_number} da OLT Parks. ${serviceResult.error || 'Verifique o log.'}`,
      output: serviceResult.output,
      error: removedFromOlt ? undefined : serviceResult.error,
    };
  }

  private async removeZte(
    slug: string,
    contractId: number | string,
    onu: Record<string, unknown>,
    olt: Record<string, unknown>,
    contract: Record<string, unknown> | undefined,
    userId?: string,
    ipAddress?: string,
  ) {
    const ponPort = Number(onu.port ?? 0);
    if (!ponPort || ponPort < 1) {
      throw new BadRequestException('Porta PON nao informada para remocao ZTE');
    }
    if (onu.ont_id == null) {
      throw new BadRequestException('ONU ID (ont_id) nao informado — impossivel remover da OLT ZTE');
    }

    const serial = String(onu.serial_number || '').trim();
    if (!serial) {
      throw new BadRequestException('Serial da ONU nao informado — impossivel validar remocao ZTE');
    }

    const payload = {
      vendor: 'zte',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      slot: Number(onu.slot ?? 0),
      pon_port: ponPort,
      onu_id: Number(onu.ont_id),
      // Guarda anti-colisao: olt-service confere se este ID na porta tem este serial.
      serial_number: serial,
    };

    const serviceResult = await this.callOltService<{
      success: boolean;
      output: string;
      error?: string;
      removed?: boolean;
      already_absent?: boolean;
    }>('/remove', payload, 200000);

    const removedFromOlt = serviceResult.success === true;
    const newStatus = removedFromOlt ? 'removed' : 'error';

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, trimOltSessionLog(serviceResult.output || ''), contractId],
    );

    try {
      await this.activityLogsService.log(slug, {
        clientId: contract?.client_id as number | string | undefined,
        contractId,
        application: 'provix',
        userId,
        relatedObject: `ONU ${serial}`,
        action: removedFromOlt
          ? serviceResult.already_absent
            ? `ONU ${serial} ja ausente na OLT ZTE ${olt.name} (remocao idempotente)`
            : `ONU ${serial} removida da OLT ZTE ${olt.name}`
          : `Erro ao remover ONU ${serial} na OLT ZTE: ${serviceResult.error || 'falha no microservico'}`,
        ipAddress,
      });
    } catch (logErr) {
      this.logger.error(`Falha ao registrar log de remocao ZTE: ${(logErr as Error).message}`);
    }

    if (removedFromOlt) {
      const [authOnu] = await this.dataSource.query(
        `
        SELECT id FROM \`provix_isp_${slug}\`.authorized_onus
        WHERE sn_onu = ? AND status = 'active' LIMIT 1
      `,
        [serial],
      );

      if (authOnu) {
        await this.authorizedOnusService.remove(slug, authOnu.id);
      }
    }

    return {
      success: removedFromOlt,
      status: newStatus,
      removed_from_olt: removedFromOlt,
      already_absent: serviceResult.already_absent === true,
      message: removedFromOlt
        ? serviceResult.already_absent
          ? `ONU ${serial} ja nao estava na OLT (ID reutilizado ou ja removida). Contrato sincronizado como removida — nenhuma ONU de outro cliente foi apagada.`
          : `ONU ${serial} removida com sucesso da OLT ZTE ${olt.name}.`
        : `Falha ao remover ONU ${serial} da OLT ZTE. ${serviceResult.error || 'Verifique o log.'}`,
      output: serviceResult.output,
      error: removedFromOlt ? undefined : serviceResult.error,
    };
  }

  async remove(
    slug: string,
    contractId: number | string,
    userId?: string,
    ipAddress?: string,
    fiberDisconnectedConfirmed?: boolean,
  ) {
    const onu = await this.findByContract(slug, contractId);
    if (!onu) throw new BadRequestException('ONU nao cadastrada para este contrato');

    const accessSql = await this.oltAccessFragment(slug);
    const [olt] = await this.dataSource.query(
      `SELECT id, name, model, ip_address, ssh_port, username, password, enable_password, active, vendor,
              ${accessSql}
       FROM \`provix_isp_${slug}\`.olts WHERE id = ? AND active = 1 LIMIT 1`,
      [onu.olt_id],
    );
    if (!olt) throw new BadRequestException('OLT nao encontrada');
    this.rejectMonitorOnlyVendor(olt.vendor);

    const [contract] = await this.dataSource.query(
      `
      SELECT ct.client_id, ct.pppoe_username, cl.name AS client_name
      FROM \`provix_isp_${slug}\`.contracts ct
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    if ((olt.vendor || 'huawei') === 'parks') {
      return this.removeParks(
        slug,
        contractId,
        onu,
        olt,
        contract,
        userId,
        ipAddress,
        fiberDisconnectedConfirmed,
      );
    }

    if ((olt.vendor || 'huawei') === 'zte') {
      return this.removeZte(slug, contractId, onu, olt, contract, userId, ipAddress);
    }

    if ((olt.vendor || 'huawei') === '2flex') {
      return this.remove2flex(slug, contractId, onu, olt, contract, userId, ipAddress);
    }

    if (onu.ont_id == null) {
      throw new BadRequestException('ONT ID nao informado — impossivel remover da OLT');
    }

    const result = await this.sshExecutor.executeRemove(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      {
        slot: Number(onu.slot ?? 0),
        port: Number(onu.port ?? 0),
        ont_id: Number(onu.ont_id),
      },
      (olt.enable_password as string) || undefined,
      huaweiAccessProtocol(olt.access_protocol),
    );

    const removeOutput = result.output || '';
    const alreadyAbsent = isOntAbsentOnOlt(removeOutput);
    const removedFromOlt = isRemoveFromOltOk(removeOutput, result.success);

    const newStatus = removedFromOlt ? 'removed' : 'error';
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, trimOltSessionLog(removeOutput), contractId],
    );

    await this.activityLogsService.log(slug, {
      clientId: contract?.client_id,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `ONU ${onu.serial_number}`,
      action: removedFromOlt
        ? alreadyAbsent
          ? `ONU ${onu.serial_number} ja nao estava na OLT ${olt.name}. Cadastro removido do sistema.`
          : `ONU ${onu.serial_number} removida da OLT ${olt.name}`
        : `Erro ao remover ONU ${onu.serial_number}: ${result.error || 'falha SSH'}`,
      ipAddress,
    });

    if (removedFromOlt) {
      const [authOnu] = await this.dataSource.query(
        `
        SELECT id FROM \`provix_isp_${slug}\`.authorized_onus
        WHERE sn_onu = ? AND status = 'active' LIMIT 1
      `,
        [onu.serial_number],
      );

      if (authOnu) {
        await this.authorizedOnusService.remove(slug, authOnu.id);
      }
    }

    return {
      success: removedFromOlt,
      status: newStatus,
      removed_from_olt: removedFromOlt,
      already_absent: alreadyAbsent,
      message: removedFromOlt
        ? alreadyAbsent
          ? `ONU ${onu.serial_number} nao existe na OLT ${olt.name}. O cadastro foi removido do sistema.`
          : `ONU ${onu.serial_number} removida com sucesso da OLT ${olt.name}.`
        : `Falha ao remover ONU ${onu.serial_number} da OLT. ${result.error || 'Verifique o log.'}`,
      output: result.output,
      error: removedFromOlt ? undefined : result.error,
    };
  }

  async reset(slug: string, contractId: number | string, userId?: string, ipAddress?: string) {
    const onu = await this.findByContract(slug, contractId);
    if (!onu) throw new BadRequestException('ONU nao cadastrada para este contrato');

    const accessSql = await this.oltAccessFragment(slug);
    const [olt] = await this.dataSource.query(
      `SELECT id, name, model, ip_address, ssh_port, username, password, enable_password, active, vendor,
              ${accessSql}
       FROM \`provix_isp_${slug}\`.olts WHERE id = ? AND active = 1 LIMIT 1`,
      [onu.olt_id],
    );
    if (!olt) throw new BadRequestException('OLT nao encontrada');

    const vendor = olt.vendor || 'huawei';
    if (vendor !== 'huawei') {
      throw new BadRequestException(
        `Reinicio de ONU ainda nao implementado para OLT ${vendor}.`,
      );
    }

    if (onu.ont_id == null) {
      throw new BadRequestException('ONT ID nao informado — impossivel reiniciar na OLT');
    }

    const [contract] = await this.dataSource.query(
      `
      SELECT ct.client_id, ct.pppoe_username, cl.name AS client_name
      FROM \`provix_isp_${slug}\`.contracts ct
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    const result = await this.sshExecutor.executeReset(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      {
        slot: Number(onu.slot ?? 0),
        port: Number(onu.port ?? 0),
        ont_id: Number(onu.ont_id),
      },
      (olt.enable_password as string) || undefined,
      huaweiAccessProtocol(olt.access_protocol),
    );

    const resetOk = isResetFromOltOk(result.output || '', result.success);

    await this.activityLogsService.log(slug, {
      clientId: contract?.client_id,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `ONU ${onu.serial_number}`,
      action: resetOk
        ? `ONU ${onu.serial_number} reiniciada na OLT ${olt.name}`
        : `Erro ao reiniciar ONU ${onu.serial_number}: ${result.error || 'falha SSH'}`,
      ipAddress,
    });

    return {
      success: resetOk,
      reset_on_olt: resetOk,
      message: resetOk
        ? `ONU ${onu.serial_number} reiniciada na OLT ${olt.name}.`
        : `Falha ao reiniciar ONU ${onu.serial_number} na OLT. ${result.error || 'Verifique o log.'}`,
      output: result.output,
      error: resetOk ? undefined : result.error,
    };
  }

  async checkStatus(slug: string, contractId: number | string) {
    const onu = await this.findByContract(slug, contractId);
    if (!onu) return { provisioned: false };

    if (onu.ont_id == null) {
      return {
        provisioned: onu.status === 'provisioned',
        onu,
        error: 'ONT ID nao informado. Informe o ID atribuido pela OLT antes de consultar o sinal.',
      };
    }

    const accessSql = await this.oltAccessFragment(slug);
    const [olt] = await this.dataSource.query(
      `SELECT id, name, model, ip_address, ssh_port, username, password, enable_password, active, vendor,
              ${accessSql}
       FROM \`provix_isp_${slug}\`.olts WHERE id = ? AND active = 1 LIMIT 1`,
      [onu.olt_id],
    );
    if (!olt) {
      return { provisioned: onu.status === 'provisioned', onu };
    }

    if (olt.vendor === 'cdata' || olt.vendor === 'hioso') {
      return {
        provisioned: onu.status === 'provisioned',
        onu,
        error: 'Consulta de sinal por CLI nao se aplica a C-Data e HiOSO. O sinal entra pelo monitoramento SNMP.',
      };
    }

    if ((olt.vendor || 'huawei') === 'zte') {
      return this.checkStatusZte(slug, contractId, onu, olt);
    }

    if ((olt.vendor || 'huawei') === '2flex') {
      return this.checkStatus2flex(slug, contractId, onu, olt);
    }

    if ((olt.vendor || 'huawei') === 'parks') {
      return {
        provisioned: onu.status === 'provisioned',
        onu,
        error: 'Consulta de sinal optico nao implementada para OLT Parks.',
      };
    }

    const script = this.oltTemplatesService.fillTemplate(DEFAULT_STATUS_SCRIPT, onu);
    const result = await this.sshExecutor.executeScript(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      script,
      this.oltSshOptions(olt, script, 90000),
    );

    if (!result.success) {
      return {
        provisioned: onu.status === 'provisioned',
        onu,
        error: result.error || 'Falha ao consultar sinal na OLT',
        raw_output: result.output?.substring(0, 1000),
      };
    }

    const signalMatch = result.output?.match(/^\s*Rx optical power\(dBm\)\s*:\s*(-?\d+(?:\.\d+)?)/im);
    const signal = signalMatch ? parseFloat(signalMatch[1]) : null;

    const txMatch = result.output?.match(/^\s*Tx optical power\(dBm\)\s*:\s*(-?\d+(?:\.\d+)?)/im);
    const tx_signal = txMatch ? parseFloat(txMatch[1]) : null;

    const oltRxMatch = result.output?.match(/^\s*OLT Rx ONT optical power\(dBm\)\s*:\s*(-?\d+(?:\.\d+)?)/im);
    const olt_rx_signal = oltRxMatch ? parseFloat(oltRxMatch[1]) : null;

    const online = signal !== null;

    if (signal !== null) {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.contract_onus SET
          last_signal = ?, last_check = NOW()
        WHERE contract_id = ?
      `,
        [signal, contractId],
      );
      onu.last_signal = signal;
      onu.last_check = new Date();
    }

    return {
      provisioned: onu.status === 'provisioned',
      online,
      signal,
      tx_signal,
      olt_rx_signal,
      raw_output: result.output?.substring(0, 1000),
      onu,
    };
  }

  private async checkStatus2flex(
    slug: string,
    contractId: number | string,
    onu: Record<string, unknown>,
    olt: Record<string, unknown>,
  ) {
    const payload = {
      vendor: '2flex',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      enable_password: olt.enable_password || undefined,
      slot: Number(onu.slot ?? 0),
      pon_port: Number(onu.port ?? 0),
      onu_id: Number(onu.ont_id),
    };

    let serviceResult: {
      success: boolean;
      olt_rx_dbm?: number | null;
      onu_rx_dbm?: number | null;
      onu_tx_dbm?: number | null;
      phase_state?: string | null;
      online?: boolean;
      output?: string;
      error?: string;
    };
    try {
      serviceResult = await this.callOltService('/onu-signal', payload, 120000);
    } catch (err) {
      return {
        provisioned: onu.status === 'provisioned',
        onu,
        error: (err as Error).message || 'Falha ao consultar sinal na OLT 2Flex',
      };
    }

    const signal = serviceResult.onu_rx_dbm ?? null;
    const olt_rx_signal = serviceResult.olt_rx_dbm ?? null;
    const online = serviceResult.online === true || signal !== null;

    if (signal !== null) {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.contract_onus SET
          last_signal = ?, last_check = NOW()
        WHERE contract_id = ?
      `,
        [signal, contractId],
      );
      onu.last_signal = signal;
      onu.last_check = new Date();
    }

    return {
      provisioned: onu.status === 'provisioned',
      online,
      signal,
      olt_rx_signal,
      onu_tx_dbm: serviceResult.onu_tx_dbm ?? null,
      phase_state: serviceResult.phase_state ?? null,
      raw_output: serviceResult.output?.substring(0, 1000),
      onu,
      error: serviceResult.success === false ? serviceResult.error : undefined,
    };
  }

  private async checkStatusZte(
    slug: string,
    contractId: number | string,
    onu: Record<string, unknown>,
    olt: Record<string, unknown>,
  ) {
    const payload = {
      vendor: 'zte',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      slot: Number(onu.slot ?? 0),
      pon_port: Number(onu.port ?? 0),
      onu_id: Number(onu.ont_id),
    };

    let serviceResult: {
      success: boolean;
      olt_rx_dbm?: number | null;
      onu_rx_dbm?: number | null;
      admin_state?: string | null;
      phase_state?: string | null;
      output?: string;
      error?: string;
    };
    try {
      serviceResult = await this.callOltService('/onu-signal', payload, 150000);
    } catch (err) {
      return {
        provisioned: onu.status === 'provisioned',
        onu,
        error: (err as Error).message || 'Falha ao consultar sinal na OLT ZTE',
      };
    }

    // ONU Rx (sinal visto pela ONU) mapeia para "signal", igual ao fluxo Huawei.
    const signal = serviceResult.onu_rx_dbm ?? null;
    const olt_rx_signal = serviceResult.olt_rx_dbm ?? null;
    const online =
      signal !== null ||
      olt_rx_signal !== null ||
      (serviceResult.phase_state || '').toLowerCase() === 'working';

    if (signal !== null) {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.contract_onus SET
          last_signal = ?, last_check = NOW()
        WHERE contract_id = ?
      `,
        [signal, contractId],
      );
      onu.last_signal = signal;
      onu.last_check = new Date();
    }

    return {
      provisioned: onu.status === 'provisioned',
      online,
      signal,
      olt_rx_signal,
      admin_state: serviceResult.admin_state ?? null,
      phase_state: serviceResult.phase_state ?? null,
      raw_output: (serviceResult.output || '').substring(0, 1000),
      onu,
    };
  }

  private rejectMonitorOnlyVendor(vendor: string | null | undefined) {
    if (vendor === 'cdata' || vendor === 'hioso') {
      throw new BadRequestException(
        'Provisionamento de C-Data e HiOSO ainda nao esta neste modulo. Estas OLTs entram apenas no monitoramento SNMP.',
      );
    }
  }
}
