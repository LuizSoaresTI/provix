import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';
import { MikrotikService, mikrotikVpnOptionsFromNas } from '../../nas/mikrotik.service';
import { nasLinkedToPopSql } from '../../nas/nas-pop.util';

export const DEVICE_PORTS: Record<string, number> = {
  ont_huawei: 80,
  router_mikrotik: 8291,
  router_tplink: 8080,
  router_other: 80,
};

export const DEVICE_TYPE_LABELS: Record<string, string> = {
  ont_huawei: 'ONT Huawei',
  router_mikrotik: 'Roteador Mikrotik',
  router_tplink: 'Roteador TP-Link',
  router_other: 'Outro',
};

@Injectable()
export class RemoteAccessService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private mikrotikService: MikrotikService,
  ) {}

  private decryptPassword(encrypted: string): string {
    const [ivHex, encryptedHex] = encrypted.split(':');
    const key = crypto.scryptSync(process.env.JWT_SECRET || 'default', 'provix-nas', 32);
    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedHex, 'hex')),
      decipher.final(),
    ]).toString();
  }

  private resolveDevicePort(deviceType: string | null, deviceAccessPort: number | null): number {
    if (deviceType === 'ont_huawei') return 80;
    if (deviceAccessPort && deviceAccessPort > 0) return deviceAccessPort;
    if (deviceType && DEVICE_PORTS[deviceType]) return DEVICE_PORTS[deviceType];
    return 80;
  }

  private async getNasForContract(
    slug: string,
    contract: { nas_id?: number | string; pop_id?: number | string },
  ) {
    const schema = `provix_isp_${slug}`;

    if (contract.nas_id) {
      const [nas] = await this.dataSource.query(
        `SELECT * FROM \`${schema}\`.nas WHERE id = ? AND is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
        [contract.nas_id],
      );
      if (nas) return nas;
    }

    if (contract.pop_id) {
      const [nas] = await this.dataSource.query(
        `SELECT n.* FROM \`${schema}\`.nas n
         WHERE ${nasLinkedToPopSql(schema, 'n')} AND n.is_active = 1 AND n.type = 'mikrotik_api'
         LIMIT 1`,
        [contract.pop_id, contract.pop_id],
      );
      if (nas) return nas;
    }

    const [fallback] = await this.dataSource.query(
      `SELECT * FROM \`${schema}\`.nas WHERE is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
    );
    return fallback || null;
  }

  async getAccessData(slug: string, contractId: number) {
    const [data] = await this.dataSource.query(
      `
      SELECT
        ct.id               AS contract_id,
        ct.nas_id,
        ct.pop_id,
        ct.pppoe_username,
        ct.device_type,
        ct.device_access_port,
        cl.name             AS client_name,
        n.id                AS nas_id_resolved,
        n.host              AS nas_ip,
        n.name              AS nas_name
      FROM \`provix_isp_${slug}\`.contracts ct
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      LEFT JOIN \`provix_isp_${slug}\`.nas n ON n.id = ct.nas_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    if (!data) throw new NotFoundException('Contrato nao encontrado');

    const port = this.resolveDevicePort(data.device_type, data.device_access_port);
    const nas = await this.getNasForContract(slug, data);

    return {
      contract_id: contractId,
      client_name: data.client_name,
      pppoe_username: data.pppoe_username,
      device_type: data.device_type,
      device_type_label: data.device_type ? DEVICE_TYPE_LABELS[data.device_type] || data.device_type : null,
      device_port: port,
      nas_ip: nas?.host || null,
      nas_id: nas?.id || null,
      nas_name: nas?.name || null,
      has_nas: !!nas?.host,
    };
  }

  async createNatRule(slug: string, contractId: number, clientIp: string, durationMinutes = 30) {
    if (!clientIp?.trim()) {
      throw new BadRequestException('IP do cliente e obrigatorio');
    }

    const [contract] = await this.dataSource.query(
      `SELECT id, nas_id, pop_id, device_type, device_access_port FROM \`provix_isp_${slug}\`.contracts WHERE id = ?`,
      [contractId],
    );
    if (!contract) throw new NotFoundException('Contrato nao encontrado');

    const access = await this.getAccessData(slug, contractId);
    if (!access.has_nas) {
      throw new BadRequestException('Nenhum NAS Mikrotik configurado para este contrato');
    }

    const nas = await this.getNasForContract(slug, contract);
    if (!nas?.password_encrypted) {
      throw new BadRequestException('NAS sem senha API configurada');
    }

    const password = this.decryptPassword(nas.password_encrypted);
    const externalPort = Math.floor(Math.random() * 1000) + 55000;
    const comment = `provix-remote-ct${contractId}-${Date.now()}`;
    const minutes = Math.min(Math.max(durationMinutes || 30, 5), 120);

    try {
      await this.mikrotikService.createRemoteNatRule(
        nas.host,
        nas.port || 8728,
        nas.username,
        password,
        {
          dstAddress: nas.host,
          externalPort,
          clientIp: clientIp.trim(),
          devicePort: access.device_port,
          comment,
          durationMinutes: minutes,
        },
        mikrotikVpnOptionsFromNas(nas),
      );
    } catch (err: any) {
      const detail = err?.message || String(err);
      throw new BadRequestException(
        `Erro ao criar regra no Mikrotik: ${detail}. Verifique se o NAS aceita API e se dst-nat esta habilitado.`,
      );
    }

    return {
      access_url: `http://${nas.host}:${externalPort}`,
      external_port: externalPort,
      device_port: access.device_port,
      nas_ip: nas.host,
      expires_in_minutes: minutes,
      comment,
      client_name: access.client_name,
      pppoe_username: access.pppoe_username,
      device_type_label: access.device_type_label,
    };
  }

  async removeNatRule(slug: string, contractId: number, comment: string) {
    if (!comment?.trim()) {
      return { message: 'Comentario da regra nao informado' };
    }

    const [contract] = await this.dataSource.query(
      `SELECT id, nas_id, pop_id FROM \`provix_isp_${slug}\`.contracts WHERE id = ?`,
      [contractId],
    );
    if (!contract) throw new NotFoundException('Contrato nao encontrado');

    const nas = await this.getNasForContract(slug, contract);
    if (!nas?.password_encrypted) {
      return { message: 'Sem NAS configurado' };
    }

    const password = this.decryptPassword(nas.password_encrypted);

    try {
      await this.mikrotikService.removeRemoteNatRule(
        nas.host,
        nas.port || 8728,
        nas.username,
        password,
        comment.trim(),
        mikrotikVpnOptionsFromNas(nas),
      );
      return { message: 'Acesso remoto encerrado' };
    } catch {
      return { message: 'Regra ja removida ou expirada' };
    }
  }
}
