import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { CreateOltDto } from './dto/create-olt.dto';
import { UpdateOltDto } from './dto/update-olt.dto';
import { SshExecutorService } from './ssh-executor.service';
import { huaweiAccessProtocol } from './huawei-telnet';
import { oltAccessColumnFlags, oltAccessSelect, oltMonitorColumnFlags, oltMonitorSelect, oltWanColumnFlags, oltWanSelectList } from './olt-columns';

const OLT_SERVICE_URL = process.env.OLT_SERVICE_URL || 'http://127.0.0.1:5000';

@Injectable()
export class OltService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private sshExecutor: SshExecutorService,
    private httpService: HttpService,
  ) {}

  async findAll(slug: string) {
    const schema = `provix_isp_${slug}`;
    const flags = await oltWanColumnFlags(this.dataSource, schema);
    const access = await oltAccessColumnFlags(this.dataSource, schema);
    return this.dataSource.query(`
      SELECT o.id, o.name, o.model, o.ip_address, o.ssh_port, o.username, o.active,
             o.vendor, o.default_vlan, o.default_lineprofile, o.default_srvprofile,
             ${oltAccessSelect(access.access, 'o')},
             ${oltWanSelectList(flags, 'o')},
             (SELECT COUNT(*) FROM \`provix_isp_${slug}\`.olt_templates t
              WHERE t.olt_id = o.id AND t.active = 1) AS template_count
      FROM \`provix_isp_${slug}\`.olts o
      ORDER BY o.name ASC
    `);
  }

  async findOne(slug: string, id: number) {
    const schema = `provix_isp_${slug}`;
    const flags = await oltWanColumnFlags(this.dataSource, schema);
    const access = await oltAccessColumnFlags(this.dataSource, schema);
    const monitor = await oltMonitorColumnFlags(this.dataSource, schema);
    const [olt] = await this.dataSource.query(
      `SELECT id, name, model, ip_address, ssh_port, username, password, enable_password, active,
              vendor, default_vlan, default_lineprofile, default_srvprofile, created_at, updated_at,
              ${oltAccessSelect(access.access)},
              ${oltWanSelectList(flags)},
              ${oltMonitorSelect(monitor)}
       FROM \`${schema}\`.olts WHERE id = ?`,
      [id],
    );
    if (!olt) throw new NotFoundException('OLT nao encontrada');
    return olt;
  }

  async create(slug: string, dto: CreateOltDto) {
    const schema = `provix_isp_${slug}`;
    const flags = await oltWanColumnFlags(this.dataSource, schema);
    const access = await oltAccessColumnFlags(this.dataSource, schema);
    const monitor = await oltMonitorColumnFlags(this.dataSource, schema);
    const columns = [
      'name', 'model', 'ip_address', 'ssh_port', 'username', 'password', 'enable_password',
      'default_vlan', 'default_lineprofile', 'default_srvprofile', 'vendor',
    ];
    const values: unknown[] = [
      dto.name,
      dto.model || null,
      dto.ip_address,
      dto.ssh_port || 22,
      dto.username,
      dto.password,
      dto.enable_password || null,
      dto.default_vlan ?? null,
      dto.default_lineprofile || null,
      dto.default_srvprofile || null,
      dto.vendor || 'huawei',
    ];
    if (access.access) {
      columns.push('access_protocol');
      values.push(
        (dto.vendor || 'huawei') === 'huawei' && dto.access_protocol === 'telnet' ? 'telnet' : 'ssh',
      );
    }
    if (flags.gemport && dto.default_gemport !== undefined) {
      columns.push('default_gemport');
      values.push(dto.default_gemport);
    }
    if (flags.tr069 && dto.tr069_profile_id !== undefined) {
      columns.push('tr069_profile_id');
      values.push(dto.tr069_profile_id);
    }
    if (flags.wanProfile && dto.wan_profile_id !== undefined) {
      columns.push('wan_profile_id');
      values.push(dto.wan_profile_id);
    }
    this.pushMonitorColumns(monitor, columns, values, dto);
    const result = await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.olts
        (${columns.join(', ')})
      VALUES (${columns.map(() => '?').join(', ')})
    `,
      values,
    );
    return { id: result.insertId, message: 'OLT cadastrada com sucesso' };
  }

  async update(slug: string, id: number, dto: UpdateOltDto) {
    await this.findOne(slug, id);
    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];

    const flags = await oltWanColumnFlags(this.dataSource, `provix_isp_${slug}`);
    const access = await oltAccessColumnFlags(this.dataSource, `provix_isp_${slug}`);
    const monitor = await oltMonitorColumnFlags(this.dataSource, `provix_isp_${slug}`);
    const fields: (keyof UpdateOltDto)[] = [
      'name',
      'model',
      'ip_address',
      'ssh_port',
      'username',
      'password',
      'enable_password',
      'active',
      'default_vlan',
      'default_lineprofile',
      'default_srvprofile',
      'vendor',
    ];
    if (flags.gemport) fields.push('default_gemport');
    if (flags.tr069) fields.push('tr069_profile_id');
    if (flags.wanProfile) fields.push('wan_profile_id');
    if (access.access) fields.push('access_protocol');
    if (monitor.community) fields.push('snmp_community');
    if (monitor.port) fields.push('snmp_port');
    if (monitor.version) fields.push('snmp_version');
    if (monitor.monitor) fields.push('monitor_enabled');
    if (monitor.pon) fields.push('pon_standard');

    for (const field of fields) {
      if (dto[field] !== undefined) {
        sets.push(`${field} = ?`);
        params.push(this.monitorFieldValue(field, dto));
      }
    }

    params.push(id);
    await this.dataSource.query(
      `UPDATE \`provix_isp_${slug}\`.olts SET ${sets.join(', ')} WHERE id = ?`,
      params,
    );
    return { message: 'OLT atualizada' };
  }

  private pushMonitorColumns(
    monitor: { community: boolean; port: boolean; version: boolean; monitor: boolean; pon: boolean },
    columns: string[],
    values: unknown[],
    dto: CreateOltDto,
  ) {
    if (monitor.community) {
      columns.push('snmp_community');
      values.push(dto.snmp_community?.trim() || null);
    }
    if (monitor.port) {
      columns.push('snmp_port');
      values.push(dto.snmp_port || 161);
    }
    if (monitor.version) {
      columns.push('snmp_version');
      values.push(dto.snmp_version === '1' ? '1' : '2c');
    }
    if (monitor.monitor) {
      columns.push('monitor_enabled');
      values.push(dto.monitor_enabled === false ? 0 : 1);
    }
    if (monitor.pon) {
      columns.push('pon_standard');
      values.push(dto.pon_standard === 'epon' ? 'epon' : 'gpon');
    }
  }

  private monitorFieldValue(field: keyof UpdateOltDto, dto: UpdateOltDto) {
    if (field === 'access_protocol' && dto.vendor && dto.vendor !== 'huawei') return 'ssh';
    if (field === 'snmp_community') return dto.snmp_community?.trim() || null;
    if (field === 'snmp_port') return dto.snmp_port || 161;
    if (field === 'snmp_version') return dto.snmp_version === '1' ? '1' : '2c';
    if (field === 'monitor_enabled') return dto.monitor_enabled ? 1 : 0;
    if (field === 'pon_standard') return dto.pon_standard === 'epon' ? 'epon' : 'gpon';
    return dto[field];
  }

  async remove(slug: string, id: number) {
    const olt = await this.findOne(slug, id);
    const schema = `provix_isp_${slug}`;

    const [linkedOnus] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM \`${schema}\`.\`contract_onus\`
       WHERE olt_id = ? AND status IN ('pending', 'provisioned', 'error')`,
      [id],
    );
    const onuCount = Number(linkedOnus?.total || 0);
    if (onuCount > 0) {
      throw new BadRequestException(
        `Nao e possivel excluir: existem ${onuCount} ONU(s) vinculada(s) a esta OLT. Remova as ONUs dos contratos antes.`,
      );
    }

    const [activeAuth] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM \`${schema}\`.\`authorized_onus\`
       WHERE olt_id = ? AND status = 'active'`,
      [id],
    );
    const authCount = Number(activeAuth?.total || 0);
    if (authCount > 0) {
      throw new BadRequestException(
        `Nao e possivel excluir: existem ${authCount} ONU(s) autorizada(s) nesta OLT. Remova-as na aba ONU Autorizadas antes.`,
      );
    }

    await this.dataSource.query(
      `DELETE FROM \`${schema}\`.\`olt_templates\` WHERE olt_id = ?`,
      [id],
    );

    const [parksTable] = await this.dataSource.query(
      `SELECT 1 AS ok FROM information_schema.tables
       WHERE table_schema = ? AND table_name = 'olt_parks_port_profiles' LIMIT 1`,
      [schema],
    );
    if (parksTable) {
      await this.dataSource.query(
        `DELETE FROM \`${schema}\`.\`olt_parks_port_profiles\` WHERE olt_id = ?`,
        [id],
      );
    }

    await this.dataSource.query(`DELETE FROM \`${schema}\`.\`olts\` WHERE id = ?`, [id]);
    return { message: `OLT "${olt.name}" excluida` };
  }

  async testConnection(slug: string, id: number) {
    const olt = await this.findOne(slug, id);

    if ((olt.vendor || 'huawei') === 'parks') {
      return this.testMicroserviceConnection(olt, 'parks');
    }

    // ZTE fala Telnet (nao SSH2) — roteia para o microservico Flask.
    if ((olt.vendor || 'huawei') === 'zte') {
      return this.testMicroserviceConnection(olt, 'zte');
    }

    // 2Flex: Telnet via microservico (sem provisionamento ainda — so test-connection).
    if ((olt.vendor || 'huawei') === '2flex') {
      return this.testMicroserviceConnection(olt, '2flex');
    }

    const scriptOpts = {
      enablePassword: olt.enable_password || undefined,
      needConfig: false,
      timeoutMs: 30000,
      protocol: huaweiAccessProtocol(olt.access_protocol),
    };

    // MA5800: display version costuma funcionar no modo usuario (>)
    let result = await this.sshExecutor.executeScript(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      'display version',
      { ...scriptOpts, needEnable: false },
    );

    if (!result.success) {
      result = await this.sshExecutor.executeScript(
        olt.ip_address,
        olt.ssh_port,
        olt.username,
        olt.password,
        'display version',
        { ...scriptOpts, needEnable: true },
      );
    }

    return {
      connected: result.success,
      output: result.output?.substring(0, 500),
      error: result.error,
    };
  }

  private async testMicroserviceConnection(
    olt: Record<string, unknown>,
    vendor: 'parks' | 'zte' | '2flex',
  ) {
    try {
      const response = await firstValueFrom(
        this.httpService.post(
          `${OLT_SERVICE_URL}/test-connection`,
          {
            vendor,
            host: olt.ip_address,
            port: olt.ssh_port || 23,
            username: olt.username,
            password: olt.password,
            enable_password: olt.enable_password || undefined,
          },
          // Telnet ZTE pode levar ~50s no login; margem ampla (Apache ProxyTimeout=300, frontend sem timeout).
          { timeout: 120000 },
        ),
      );
      const data = response.data as { success?: boolean; output?: string; error?: string };
      return {
        connected: data.success === true,
        output: data.output?.substring(0, 500) || '',
        error: data.error,
      };
    } catch (error: any) {
      if (error?.response?.data?.error) {
        return {
          connected: false,
          output: '',
          error: String(error.response.data.error),
        };
      }
      if (error?.code === 'ECONNREFUSED' || error?.code === 'ETIMEDOUT') {
        return {
          connected: false,
          output: '',
          error: `Microservico OLT indisponivel (${OLT_SERVICE_URL}). Verifique se olt-service esta em execucao.`,
        };
      }
      return {
        connected: false,
        output: '',
        error: error?.message || 'Falha de comunicacao com o microservico OLT',
      };
    }
  }

  async getAutofindOnus(slug: string, oltId: number) {
    const olt = await this.findOne(slug, oltId);

    if ((olt.vendor || 'huawei') === 'zte') {
      return this.getZteAutofindOnus(oltId, olt);
    }

    if ((olt.vendor || 'huawei') === '2flex') {
      return this.get2flexAutofindOnus(oltId, olt);
    }

    const result = await this.sshExecutor.executeScript(
      olt.ip_address,
      olt.ssh_port,
      olt.username,
      olt.password,
      'display ont autofind all',
      {
        enablePassword: olt.enable_password || undefined,
        needEnable: true,
        needConfig: true,
        timeoutMs: 90000,
        protocol: huaweiAccessProtocol(olt.access_protocol),
      },
    );

    if (!result.success) {
      const hint = result.output?.slice(-300).replace(/\s+/g, ' ').trim();
      throw new BadRequestException(
        `Erro ao buscar ONUs: ${result.error || 'falha na conexao com a OLT'}${hint ? ` — ${hint}` : ''}`,
      );
    }

    const onus = this.parseAutofindOutput(result.output);

    return {
      olt_id: oltId,
      olt_name: olt.name,
      onus,
      total: onus.length,
    };
  }

  private async postOltService<T>(
    path: string,
    payload: Record<string, unknown>,
    timeoutMs: number,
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
      if (error?.code === 'ECONNREFUSED' || error?.code === 'ETIMEDOUT' || error?.code === 'ECONNABORTED') {
        throw new BadRequestException(
          `Microservico OLT indisponivel (${OLT_SERVICE_URL}). Verifique se olt-service esta em execucao.`,
        );
      }
      throw new BadRequestException(
        error?.message || 'Falha de comunicacao com o microservico OLT',
      );
    }
  }

  private async getZteAutofindOnus(oltId: number, olt: Record<string, unknown>) {
    const payload = {
      vendor: 'zte',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
    };

    let serviceResult: {
      success?: boolean;
      onus?: { oltIndex?: string; model?: string; sn?: string }[];
      error?: string;
    };
    try {
      // Login Telnet ZTE pode levar ~50-90s; margem ampla como no /onu-signal e test-connection.
      serviceResult = await this.postOltService('/uncfg-onus', payload, 150000);
    } catch (error: any) {
      throw new BadRequestException(
        `Erro ao buscar ONUs ZTE: ${error?.message || 'falha de comunicacao com o microservico'}`,
      );
    }

    const onus = (serviceResult.onus || []).map((item) => {
      // oltIndex ZTE: "gpon-olt_1/{slot}/{pon_port}" -> fsp "1/{slot}/{pon_port}"
      const fsp = String(item.oltIndex || '').replace(/^gpon-olt_/, '');
      const parts = fsp.split('/');
      const slot = parts[1] || '0';
      const port = parts[2] || '0';
      return {
        serial_number: String(item.sn || '').trim(),
        serial_display: String(item.sn || '').trim(),
        fsp,
        slot,
        port,
        ont_id: null, // ZTE uncfg nao atribui onu_id — o operador define no provisionamento
        vendor_id: null,
        equipment_id: item.model || null, // modelo detectado pela OLT
        autofind_time: null,
        status: 'uncfg',
      };
    });

    return {
      olt_id: oltId,
      olt_name: olt.name,
      onus,
      total: onus.length,
    };
  }

  private async get2flexAutofindOnus(oltId: number, olt: Record<string, unknown>) {
    const payload = {
      vendor: '2flex',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      enable_password: olt.enable_password || undefined,
    };

    let serviceResult: {
      success?: boolean;
      onus?: {
        oltIndex?: string;
        model?: string;
        sn?: string;
        vendor_id?: string;
        number?: string;
      }[];
      error?: string;
    };
    try {
      serviceResult = await this.postOltService('/uncfg-onus', payload, 150000);
    } catch (error: any) {
      throw new BadRequestException(
        `Erro ao buscar ONUs 2Flex: ${error?.message || 'falha de comunicacao com o microservico'}`,
      );
    }

    const onus = (serviceResult.onus || []).map((item) => {
      // S/P 2Flex: "0/1" -> slot 0, port 1
      const sp = String(item.oltIndex || '').replace(/\s+/g, '');
      const parts = sp.split('/');
      const slot = parts[0] || '0';
      const port = parts[1] || '0';
      return {
        serial_number: String(item.sn || '').trim(),
        serial_display: String(item.sn || '').trim(),
        fsp: sp,
        slot,
        port,
        ont_id: null,
        vendor_id: item.vendor_id || null,
        equipment_id: item.model || null,
        autofind_time: null,
        status: 'autofind',
      };
    });

    return {
      olt_id: oltId,
      olt_name: olt.name,
      onus,
      total: onus.length,
    };
  }

  async getOnuTypes(slug: string, id: number) {
    const olt = await this.findOne(slug, id);

    // onu-types e um auxiliar de UI (sugestao de modelos). So a ZTE precisa do
    // valor exato de onu_type no comando. Para outros vendors, retornamos lista
    // vazia (degrada bem no frontend, sem exigir tratamento de erro) em vez de
    // 400 — decisao registrada no modulo 85.
    if ((olt.vendor || 'huawei') !== 'zte') {
      return {
        olt_id: id,
        olt_name: olt.name,
        vendor: olt.vendor || 'huawei',
        applicable: false,
        onu_types: [],
      };
    }

    const payload = {
      vendor: 'zte',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
    };

    const serviceResult = await this.postOltService<{
      success?: boolean;
      onu_types?: { onu_type: string; description?: string }[];
      error?: string;
    }>('/onu-types', payload, 120000);

    return {
      olt_id: id,
      olt_name: olt.name,
      vendor: 'zte',
      applicable: true,
      onu_types: serviceResult.onu_types || [],
    };
  }

  async getPonOnus(slug: string, id: number, slot: number, ponPort: number) {
    const olt = await this.findOne(slug, id);
    const vendor = String(olt.vendor || 'huawei');

    if (vendor !== 'zte' && vendor !== '2flex') {
      throw new BadRequestException(
        `Listagem de ONUs por porta disponivel apenas para OLT ZTE/2Flex (vendor atual: ${vendor})`,
      );
    }

    if (!Number.isInteger(slot) || slot < 0) {
      throw new BadRequestException('slot invalido');
    }
    if (!Number.isInteger(ponPort) || ponPort < 1) {
      throw new BadRequestException('porta PON invalida');
    }

    const payload: Record<string, unknown> = {
      vendor,
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      slot,
      pon_port: ponPort,
    };
    if (vendor === '2flex' && olt.enable_password) {
      payload.enable_password = olt.enable_password;
    }

    const serviceResult = await this.postOltService<{
      success?: boolean;
      onus?: { onu_id: number; onu_type: string; serial_number: string }[];
      occupied_ids?: number[];
      next_free_id?: number | null;
      error?: string;
    }>('/pon-onus', payload, 150000);

    return {
      olt_id: id,
      olt_name: olt.name,
      vendor,
      slot,
      port: ponPort,
      onus: serviceResult.onus || [],
      occupied_ids: serviceResult.occupied_ids || [],
      next_free_id: serviceResult.next_free_id ?? null,
    };
  }

  async getProvisionContext(slug: string, id: number, slot: number, ponPort: number) {
    const olt = await this.findOne(slug, id);

    if ((olt.vendor || 'huawei') !== 'zte') {
      throw new BadRequestException(
        `Contexto de provisionamento disponivel apenas para OLT ZTE (vendor atual: ${olt.vendor || 'huawei'})`,
      );
    }

    if (!Number.isInteger(slot) || slot < 0) {
      throw new BadRequestException('slot invalido');
    }
    if (!Number.isInteger(ponPort) || ponPort < 1) {
      throw new BadRequestException('porta PON invalida');
    }

    const payload = {
      vendor: 'zte',
      host: olt.ip_address,
      port: olt.ssh_port || 23,
      username: olt.username,
      password: olt.password,
      slot,
      pon_port: ponPort,
    };

    const serviceResult = await this.postOltService<{
      success?: boolean;
      onu_types?: { onu_type: string; description?: string }[];
      onus?: { onu_id: number; onu_type: string; serial_number: string }[];
      occupied_ids?: number[];
      next_free_id?: number | null;
      error?: string;
    }>('/provision-context', payload, 150000);

    return {
      olt_id: id,
      olt_name: olt.name,
      vendor: 'zte',
      slot,
      port: ponPort,
      onu_types: serviceResult.onu_types || [],
      onus: serviceResult.onus || [],
      occupied_ids: serviceResult.occupied_ids || [],
      next_free_id: serviceResult.next_free_id ?? null,
    };
  }

  private parseAutofindOutput(output: string): Record<string, unknown>[] {
    const onus: Record<string, unknown>[] = [];
    const blocks = output.split(/Number\s*:/);

    for (const block of blocks.slice(1)) {
      try {
        const getField = (label: string) => {
          const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const match = block.match(new RegExp(`${escaped}\\s*:\\s*([^\\n]+)`));
          return match ? match[1].trim() : null;
        };

        const fsp = getField('F/S/P');
        const serialRaw = getField('Ont SN');
        const vendorId = getField('VendorID');
        const equipmentId = getField('Ont EquipmentID');
        const autofindTime = getField('Ont autofind time');

        if (!serialRaw || !fsp) continue;

        const fspParts = fsp.split('/');
        const slot = fspParts[1] || '0';
        const port = fspParts[2] || '0';

        const numberMatch = block.match(/^\s*(\d+)/);
        const ontNumber = numberMatch ? numberMatch[1] : null;

        onus.push({
          serial_number: serialRaw.replace(/\s*\([^)]*\)\s*/g, '').replace(/\s/g, ''),
          serial_display: serialRaw.trim(),
          fsp,
          slot,
          port,
          ont_id: ontNumber,
          vendor_id: vendorId,
          equipment_id: equipmentId,
          autofind_time: autofindTime,
          status: 'auto-find',
        });
      } catch {
        /* ignore malformed blocks */
      }
    }

    return onus;
  }
}
