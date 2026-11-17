import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { oltWanColumnFlags, oltWanSelectList } from './olt-columns';
import {
  buildProvisionScriptPreview,
  huaweiConfigureWanBlockReason,
  maskPppoePassword,
  parseTemplateGemport,
} from './olt-huawei-scripts';

@Injectable()
export class OltTemplatesService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async findAll(slug: string, oltId?: number) {
    const where = oltId ? 'WHERE t.olt_id = ?' : '';
    const params = oltId ? [oltId] : [];

    return this.dataSource.query(
      `
      SELECT t.*, o.name AS olt_name,
             t.script_remove IS NOT NULL AS has_remove_script
      FROM \`provix_isp_${slug}\`.olt_templates t
      JOIN \`provix_isp_${slug}\`.olts o ON o.id = t.olt_id
      ${where}
      ORDER BY o.name ASC, t.name ASC
    `,
      params,
    );
  }

  async findOne(slug: string, id: number) {
    const [template] = await this.dataSource.query(
      `SELECT t.*, o.name AS olt_name
       FROM \`provix_isp_${slug}\`.olt_templates t
       JOIN \`provix_isp_${slug}\`.olts o ON o.id = t.olt_id
       WHERE t.id = ?`,
      [id],
    );
    if (!template) throw new NotFoundException('Template nao encontrado');
    return template;
  }

  async findByOlt(slug: string, oltId: number) {
    return this.dataSource.query(
      `
      SELECT id, name, olt_id
      FROM \`provix_isp_${slug}\`.olt_templates
      WHERE olt_id = ? AND active = 1
      ORDER BY name ASC
    `,
      [oltId],
    );
  }

  async create(slug: string, dto: Record<string, unknown>) {
    const result = await this.dataSource.query(
      `
      INSERT INTO \`provix_isp_${slug}\`.olt_templates
        (olt_id, name, script_provision, script_remove)
      VALUES (?, ?, ?, ?)
    `,
      [dto.olt_id, dto.name, dto.script_provision, dto.script_remove || null],
    );
    return { id: result.insertId, message: 'Template criado com sucesso' };
  }

  async update(slug: string, id: number, dto: Record<string, unknown>) {
    await this.findOne(slug, id);
    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];

    if (dto.name !== undefined) {
      sets.push('name = ?');
      params.push(dto.name);
    }
    if (dto.olt_id !== undefined) {
      sets.push('olt_id = ?');
      params.push(dto.olt_id);
    }
    if (dto.script_provision !== undefined) {
      sets.push('script_provision = ?');
      params.push(dto.script_provision);
    }
    if (dto.script_remove !== undefined) {
      sets.push('script_remove = ?');
      params.push(dto.script_remove);
    }
    if (dto.active !== undefined) {
      sets.push('active = ?');
      params.push(dto.active);
    }

    params.push(id);
    await this.dataSource.query(
      `UPDATE \`provix_isp_${slug}\`.olt_templates SET ${sets.join(', ')} WHERE id = ?`,
      params,
    );
    return { message: 'Template atualizado' };
  }

  async remove(slug: string, id: number) {
    await this.findOne(slug, id);
    await this.dataSource.query(
      `DELETE FROM \`provix_isp_${slug}\`.olt_templates WHERE id = ?`,
      [id],
    );
    return { message: 'Template removido' };
  }

  async previewScript(
    slug: string,
    templateId: number,
    onuData: Record<string, unknown>,
    contractId: string,
    configureWan = false,
  ) {
    const template = await this.findOne(slug, templateId);
    const schema = `provix_isp_${slug}`;
    const wanColumns = await oltWanColumnFlags(this.dataSource, schema);

    const [contract] = await this.dataSource.query(
      `
      SELECT ct.id, ct.pppoe_username, ${configureWan ? 'ct.pppoe_password,' : ''} cl.name AS client_name
      FROM \`${schema}\`.contracts ct
      JOIN \`${schema}\`.clients cl ON cl.id = ct.client_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    const [olt] = await this.dataSource.query(
      `SELECT vendor, ${oltWanSelectList(wanColumns)} FROM \`${schema}\`.olts WHERE id = ? LIMIT 1`,
      [template.olt_id],
    );
    const vendor = (olt?.vendor as string) || 'huawei';

    if (configureWan) {
      const blocked = huaweiConfigureWanBlockReason(vendor, contract?.pppoe_username, contract?.pppoe_password);
      if (blocked) throw new BadRequestException(blocked);
    }

    // ZTE: preview espelha comandos reais do microservico (nao o texto do template).
    if (vendor === 'zte') {
      return {
        template_name: template.name,
        script_preview: this.buildZtePreview(onuData, contract),
        variables_used: onuData,
      };
    }

    // Huawei: com todos os campos, preview usa o builder oficial (inclui service-port etc.).
    // Parks / 2Flex / demais: sempre o script_provision do template com placeholders.
    const ontId = Number(onuData.ont_id ?? 0);
    const lineprofile = String(onuData.lineprofile || '').trim();
    const srvprofile = String(onuData.srvprofile || '').trim();
    const vlan = onuData.vlan != null ? Number(onuData.vlan) : NaN;

    const useHuaweiBuilder =
      vendor === 'huawei' &&
      ontId > 0 &&
      !!lineprofile &&
      !!srvprofile &&
      !Number.isNaN(vlan);

    const oltGemport =
      olt?.default_gemport != null && olt.default_gemport !== ''
        ? Number(olt.default_gemport)
        : undefined;
    const scriptPreview = useHuaweiBuilder
      ? buildProvisionScriptPreview(
          {
            slot: Number(onuData.slot ?? 0),
            port: Number(onuData.port ?? 0),
            serial_number: String(onuData.serial_number || ''),
            lineprofile,
            srvprofile,
            vlan,
            pppoe_login: String(contract?.pppoe_username || ''),
            gemport:
              oltGemport != null && !Number.isNaN(oltGemport)
                ? oltGemport
                : parseTemplateGemport(template.script_provision),
            configure_wan: configureWan,
            pppoe_password: configureWan ? String(contract?.pppoe_password || '') : undefined,
            tr069_profile_id:
              configureWan && olt?.tr069_profile_id != null && olt.tr069_profile_id !== ''
                ? Number(olt.tr069_profile_id)
                : null,
            wan_profile_id:
              configureWan && olt?.wan_profile_id != null && olt.wan_profile_id !== ''
                ? Number(olt.wan_profile_id)
                : null,
          },
          ontId,
        )
      : this.fillTemplate(template.script_provision, onuData, contract);

    return {
      template_name: template.name,
      script_preview: maskPppoePassword(scriptPreview, configureWan ? contract?.pppoe_password : undefined),
      variables_used: onuData,
    };
  }

  // Espelha build_zte_provision_commands() do microservico Flask (olt-service/app.py).
  private buildZtePreview(onu: Record<string, unknown>, contract?: Record<string, unknown>): string {
    const slot = Number(onu.slot ?? 0);
    const ponPort = Number(onu.port ?? 0);
    const onuId = Number(onu.ont_id ?? 0);
    const onuType = String(onu.onu_type || '').trim() || '{onu_type}';
    const serial = String(onu.serial_number || onu.serial_display || '').trim() || '{serial}';
    const name = String(contract?.pppoe_username || '').trim() || '{pppoe_login}';
    const vlan = onu.vlan != null && onu.vlan !== '' ? Number(onu.vlan) : '{vlan}';
    const onuIf = `gpon-onu_1/${slot}/${ponPort}:${onuId}`;

    return [
      'configure terminal',
      `interface gpon-olt_1/${slot}/${ponPort}`,
      `onu ${onuId} type ${onuType} sn ${serial}`,
      'exit',
      `interface ${onuIf}`,
      `name ${name}`,
      'tcont 4 profile 1G-PON',
      'gemport 1 tcont 4',
      `service-port 1 vport 1 user-vlan ${vlan} vlan ${vlan}`,
      'exit',
      `pon-onu-mng ${onuIf}`,
      `service 1 gemport 1 vlan ${vlan}`,
      'exit',
      'end',
    ].join('\n');
  }

  fillTemplate(script: string, onu: Record<string, unknown>, contract?: Record<string, unknown>): string {
    const serial = String(onu.serial_number || onu.serial_display || '').trim();
    const port = String(onu.port ?? '0');
    const ontId = String(onu.ont_id ?? '0');
    const vars: Record<string, string> = {
      '{serial_number}': serial,
      '{serial}': serial,
      '{sn}': serial,
      '{slot}': String(onu.slot ?? '0'),
      '{port}': port,
      '{pon}': port,
      '{ont_id}': ontId,
      '{onu}': ontId,
      '{lineprofile}': String(onu.lineprofile || ''),
      '{srvprofile}': String(onu.srvprofile || ''),
      '{vlan}': String(onu.vlan ?? ''),
      '{cliente_nome}': String(contract?.client_name || '').substring(0, 64),
      '{pppoe_login}': String(contract?.pppoe_username || ''),
      '{descricao}': String(onu.descricao || contract?.pppoe_username || contract?.client_name || '').substring(0, 64),
      '{description}': String(onu.descricao || contract?.pppoe_username || contract?.client_name || '').substring(0, 64),
      '{desc}': String(contract?.pppoe_username || onu.descricao || '').substring(0, 64),
      '{fsp}': String(onu.fsp || ''),
    };

    let filled = script;
    for (const [key, value] of Object.entries(vars)) {
      filled = filled.split(key).join(value);
    }
    return filled;
  }

  validateFilledScript(script: string): string | null {
    const unreplaced = script.match(/\{[a-z_]+\}/gi);
    if (!unreplaced?.length) return null;
    const unique = [...new Set(unreplaced)];
    return `Variaveis nao substituidas no template: ${unique.join(', ')}. Use Preview antes de provisionar.`;
  }
}
