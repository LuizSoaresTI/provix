import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { AuthorizedOnusService } from './authorized-onus.service';
import { OltTemplatesService } from './olt-templates.service';
import { SaveOnuDto } from './dto/save-onu.dto';
import { SshExecutorService, SshScriptOptions } from './ssh-executor.service';

const DEFAULT_STATUS_SCRIPT = `interface gpon 0/{slot}
display ont optical-info {port} {ont_id}`;

@Injectable()
export class OnuService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private sshExecutor: SshExecutorService,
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
        lower.includes('ont port') ||
        lower.includes('display ont'),
      timeoutMs,
      ...extra,
    };
  }

  async findByContract(slug: string, contractId: number | string) {
    const [onu] = await this.dataSource.query(
      `
      SELECT o.*, olt.name AS olt_name, olt.model AS olt_model,
             t.name AS template_name
      FROM \`provix_isp_${slug}\`.contract_onus o
      JOIN \`provix_isp_${slug}\`.olts olt ON olt.id = o.olt_id
      LEFT JOIN \`provix_isp_${slug}\`.olt_templates t ON t.id = o.template_id
      WHERE o.contract_id = ?
      ORDER BY o.created_at DESC LIMIT 1
    `,
      [contractId],
    );
    return onu || null;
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
          olt_id = ?, template_id = ?, serial_number = ?, slot = ?, port = ?,
          ont_id = ?, lineprofile = ?, srvprofile = ?, vlan = ?,
          descricao = ?, updated_at = NOW()
        WHERE contract_id = ?
      `,
        [
          dto.olt_id,
          dto.template_id ?? null,
          dto.serial_number,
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
          (contract_id, olt_id, template_id, serial_number, slot, port,
           ont_id, lineprofile, srvprofile, vlan, descricao)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          contractId,
          dto.olt_id,
          dto.template_id ?? null,
          dto.serial_number,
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
  ) {
    const template = await this.oltTemplatesService.findOne(slug, templateId);

    const [olt] = await this.dataSource.query(
      `SELECT * FROM \`provix_isp_${slug}\`.olts WHERE id = ? AND active = 1 LIMIT 1`,
      [template.olt_id],
    );
    if (!olt) throw new BadRequestException('OLT nao encontrada');

    const [contract] = await this.dataSource.query(
      `
      SELECT ct.client_id, ct.pppoe_username, cl.name AS client_name
      FROM \`provix_isp_${slug}\`.contracts ct
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    const script = this.oltTemplatesService.fillTemplate(
      template.script_provision,
      onuData,
      contract,
    );

    const serial = String(onuData.serial_number || onuData.serial_display || '').trim();
    if (!serial || serial.length < 8) {
      throw new BadRequestException(
        'Serial da ONU invalido ou vazio. Selecione a ONU pelo Autofind antes de provisionar.',
      );
    }

    const templateError = this.oltTemplatesService.validateFilledScript(script);
    if (templateError) {
      throw new BadRequestException(templateError);
    }

    const { phase1, phase2 } = this.splitProvisionScript(script);
    const fallbackOntId =
      onuData.ont_id != null ? Number(onuData.ont_id) : undefined;

    const sshResult = await this.sshExecutor.executeScript(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      phase1,
      this.oltSshOptions(olt, script, 90000, {
        fallbackOntId,
        phase2Builder: phase2
          ? (_output, ontId) => {
              if (ontId == null) return null;
              const filled = this.oltTemplatesService.fillTemplate(
                template.script_provision,
                { ...onuData, ont_id: ontId },
                contract,
              );
              return this.splitProvisionScript(filled).phase2;
            }
          : undefined,
      }),
    );

    let fullOutput = sshResult.output || '';
    let combinedSuccess = sshResult.success;
    let lastError: string | undefined = sshResult.error;

    let workingOnuData = { ...onuData };
    const ontIdFromOlt =
      sshResult.ontId != null
        ? String(sshResult.ontId)
        : fullOutput.match(/ONTID\s*:\s*(\d+)/i)?.[1];
    if (ontIdFromOlt) {
      workingOnuData.ont_id = parseInt(ontIdFromOlt, 10);
    }

    const result = { success: combinedSuccess, output: fullOutput, error: lastError };
    const parsedOntId = ontIdFromOlt ? parseInt(ontIdFromOlt, 10) : workingOnuData.ont_id;

    const phase2Succeeded =
      !phase2 || (combinedSuccess && !/Failure\s*:/i.test(fullOutput));
    const ontAddSucceeded =
      !/\bont add\b/i.test(script) || /success\s*:\s*1/i.test(fullOutput);
    const skipOntAddRecovery =
      Boolean(phase2) &&
      workingOnuData.ont_id != null &&
      phase2Succeeded &&
      !ontAddSucceeded;

    const provisionSucceeded =
      combinedSuccess &&
      phase2Succeeded &&
      (ontAddSucceeded || skipOntAddRecovery);

    await this.saveOnu(slug, contractId, {
      olt_id: olt.id,
      template_id: templateId,
      serial_number: String(onuData.serial_number || ''),
      slot: Number(onuData.slot ?? 0),
      port: Number(onuData.port ?? 0),
      ont_id: parsedOntId != null ? Number(parsedOntId) : undefined,
      lineprofile: onuData.lineprofile ? String(onuData.lineprofile) : undefined,
      srvprofile: onuData.srvprofile ? String(onuData.srvprofile) : undefined,
      vlan: onuData.vlan != null ? Number(onuData.vlan) : undefined,
      descricao: onuData.descricao ? String(onuData.descricao) : undefined,
    });

    const newStatus = provisionSucceeded ? 'provisioned' : 'error';
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, result.output?.substring(0, 2000) || null, contractId],
    );

    await this.activityLogsService.log(slug, {
      clientId: contract?.client_id,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `ONU ${onuData.serial_number}`,
      action:
        result.success && provisionSucceeded
          ? `ONU ${onuData.serial_number} provisionada via template ${template.name}${ontIdFromOlt ? ` (ONTID ${ontIdFromOlt})` : ''}`
          : `Erro ao provisionar ONU ${onuData.serial_number}: ${result.error || 'falha SSH'}`,
      ipAddress,
    });

    if (provisionSucceeded) {
      await this.authorizedOnusService.register(slug, {
        olt_id: olt.id,
        contract_id: Number(contractId),
        sn_onu: String(onuData.serial_number || ''),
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
      ont_id: parsedOntId != null ? Number(parsedOntId) : null,
      template_used: template.name,
      script_executed: script,
      output: result.output,
      error: provisionSucceeded ? undefined : result.error,
    };
  }

  private splitProvisionScript(script: string): { phase1: string; phase2: string | null } {
    const lines = script
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const addIdx = lines.findIndex((l) => /\bont add\b/i.test(l));
    if (addIdx < 0) {
      return { phase1: script, phase2: null };
    }

    let quitIdx = addIdx;
    for (let i = addIdx + 1; i < lines.length; i++) {
      if (lines[i].toLowerCase() === 'quit') {
        quitIdx = i;
        break;
      }
    }

    const phase1 = lines.slice(0, quitIdx + 1).join('\n');
    const rest = lines.slice(quitIdx + 1);
    return { phase1, phase2: rest.length ? rest.join('\n') : null };
  }

  async remove(
    slug: string,
    contractId: number | string,
    userId?: string,
    ipAddress?: string,
  ) {
    const onu = await this.findByContract(slug, contractId);
    if (!onu) throw new BadRequestException('ONU nao cadastrada para este contrato');

    const [olt] = await this.dataSource.query(
      `SELECT * FROM \`provix_isp_${slug}\`.olts WHERE id = ? AND active = 1 LIMIT 1`,
      [onu.olt_id],
    );
    if (!olt) throw new BadRequestException('OLT nao encontrada');

    let removeScript: string | null = null;
    if (onu.template_id) {
      const template = await this.oltTemplatesService.findOne(slug, onu.template_id);
      removeScript = template.script_remove;
    }
    if (!removeScript) {
      throw new BadRequestException('Template de remocao nao encontrado para esta ONU');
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

    const script = this.oltTemplatesService.fillTemplate(removeScript, onu, contract);

    const result = await this.sshExecutor.executeScript(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      script,
      this.oltSshOptions(olt, script),
    );

    const newStatus = result.success ? 'removed' : 'error';
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.contract_onus SET
        status = ?, provision_log = ?, updated_at = NOW()
      WHERE contract_id = ?
    `,
      [newStatus, result.output?.substring(0, 2000) || null, contractId],
    );

    await this.activityLogsService.log(slug, {
      clientId: contract?.client_id,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `ONU ${onu.serial_number}`,
      action: result.success
        ? `ONU ${onu.serial_number} removida da OLT ${olt.name}`
        : `Erro ao remover ONU ${onu.serial_number}: ${result.error || 'falha SSH'}`,
      ipAddress,
    });

    if (result.success) {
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

    return { success: result.success, status: newStatus, output: result.output, error: result.error };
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

    const [olt] = await this.dataSource.query(
      `SELECT * FROM \`provix_isp_${slug}\`.olts WHERE id = ? AND active = 1 LIMIT 1`,
      [onu.olt_id],
    );
    if (!olt) {
      return { provisioned: onu.status === 'provisioned', onu };
    }

    const script = this.oltTemplatesService.fillTemplate(DEFAULT_STATUS_SCRIPT, onu);
    const result = await this.sshExecutor.executeScript(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      script,
      this.oltSshOptions(olt, script, 45000),
    );

    if (!result.success) {
      return {
        provisioned: onu.status === 'provisioned',
        onu,
        error: result.error || 'Falha ao consultar sinal na OLT',
        raw_output: result.output?.substring(0, 1000),
      };
    }

    const signalMatch = result.output?.match(/Rx optical power\(dBm\)\s*:\s*(-?\d+\.?\d*)/i);
    const signal = signalMatch ? parseFloat(signalMatch[1]) : null;

    const oltRxMatch = result.output?.match(/OLT Rx ONT optical power\(dBm\)\s*:\s*(-?\d+\.?\d*)/i);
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
      olt_rx_signal,
      raw_output: result.output?.substring(0, 1000),
      onu,
    };
  }
}
