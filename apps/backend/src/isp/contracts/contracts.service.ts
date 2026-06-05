import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import * as crypto from 'crypto';
import { CreateContractDto } from './dto/create-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { ServiceOrdersService } from '../service-orders/service-orders.service';
import { MikrotikService, MIKROTIK_SUSPENDED_PROFILE } from '../nas/mikrotik.service';
import { PppoeService } from '../pppoe/pppoe.service';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { EfiService } from '../gateways/efi/efi.service';
import { AsaasService } from '../gateways/asaas/asaas.service';

interface LogContext {
  userId?: string;
  userName?: string;
  ipAddress?: string;
}

@Injectable()
export class ContractsService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private serviceOrdersService: ServiceOrdersService,
    private mikrotikService: MikrotikService,
    private pppoeService: PppoeService,
    private activityLogsService: ActivityLogsService,
    private efiService: EfiService,
    private asaasService: AsaasService,
  ) {}

  private decryptPassword(encrypted: string): string {
    const [ivHex, encryptedHex] = encrypted.split(':');
    const key = crypto.scryptSync(process.env.JWT_SECRET || 'default', 'provix-nas', 32);
    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([decipher.update(Buffer.from(encryptedHex, 'hex')), decipher.final()]).toString();
  }

  private async getNas(providerSlug: string, nasId: string) {
    const schema = `provix_isp_${providerSlug}`;
    const [nas] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`nas\` WHERE id = ?`, [nasId]);
    return nas;
  }

  private async getPlanProfile(providerSlug: string, planId: string): Promise<string> {
    const schema = `provix_isp_${providerSlug}`;
    try {
      const [plan] = await this.dataSource.query(
        `SELECT name, mikrotik_profile FROM \`${schema}\`.\`service_plans\` WHERE id = ?`,
        [planId],
      );
      if (plan?.mikrotik_profile?.trim()) return plan.mikrotik_profile.trim();
      return this.mikrotikService.resolvePlanProfile(plan?.name || 'default');
    } catch {
      const [plan] = await this.dataSource.query(
        `SELECT name FROM \`${schema}\`.\`service_plans\` WHERE id = ?`,
        [planId],
      );
      return this.mikrotikService.resolvePlanProfile(plan?.name || 'default');
    }
  }

  private async getNasForContract(providerSlug: string, contract: { nas_id?: string; pop_id?: string }) {
    const schema = `provix_isp_${providerSlug}`;

    if (contract.nas_id) {
      const [nas] = await this.dataSource.query(
        `SELECT * FROM \`${schema}\`.\`nas\` WHERE id = ? AND is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
        [contract.nas_id],
      );
      if (nas) return nas;
    }

    if (contract.pop_id) {
      const [nas] = await this.dataSource.query(
        `SELECT * FROM \`${schema}\`.\`nas\` WHERE pop_id = ? AND is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
        [contract.pop_id],
      );
      if (nas) return nas;
    }

    const [fallback] = await this.dataSource.query(
      `SELECT * FROM \`${schema}\`.\`nas\` WHERE is_active = 1 AND type = 'mikrotik_api' LIMIT 1`,
    );
    return fallback || null;
  }

  private async applyMikrotik(
    providerSlug: string,
    contract: { nas_id?: string; pop_id?: string; pppoe_username?: string },
    action: (nas: any, password: string) => Promise<void>,
  ): Promise<{ applied: boolean; warning?: string }> {
    if (!contract.pppoe_username?.trim()) {
      return { applied: false, warning: 'Contrato sem login PPPoE — Mikrotik não alterado' };
    }

    const nas = await this.getNasForContract(providerSlug, contract);
    if (!nas) {
      return { applied: false, warning: 'Nenhum NAS Mikrotik ativo encontrado — vincule NAS ao contrato ou POP' };
    }
    if (!nas.password_encrypted) {
      return { applied: false, warning: 'NAS sem senha API configurada' };
    }

    const password = this.decryptPassword(nas.password_encrypted);
    await action(nas, password);
    return { applied: true };
  }

  async findAll(providerSlug: string, filters?: { clientId?: string; status?: string; page?: number; limit?: number }) {
    const schema = `provix_isp_${providerSlug}`;
    const page = filters?.page || 1;
    const limit = filters?.limit || 15;
    const offset = (page - 1) * limit;
    let where = 'WHERE 1=1';
    const params: any[] = [];
    if (filters?.clientId) { where += ' AND co.client_id = ?'; params.push(filters.clientId); }
    if (filters?.status) { where += ' AND co.status = ?'; params.push(filters.status); }

    const [cnt] = await this.dataSource.query(`SELECT COUNT(*) as total FROM \`${schema}\`.\`contracts\` co ${where}`, params);
    const data = await this.dataSource.query(
      `SELECT co.*, cl.name as client_name, sp.name as plan_name, p.name as pop_name, n.name as nas_name FROM \`${schema}\`.\`contracts\` co LEFT JOIN \`${schema}\`.\`clients\` cl ON co.client_id = cl.id LEFT JOIN \`${schema}\`.\`service_plans\` sp ON co.service_plan_id = sp.id LEFT JOIN \`${schema}\`.\`pops\` p ON co.pop_id = p.id LEFT JOIN \`${schema}\`.\`nas\` n ON co.nas_id = n.id ${where} ORDER BY co.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    return { data, total: +cnt.total, page, limit, totalPages: Math.ceil(+cnt.total / limit) };
  }

  async findOne(providerSlug: string, id: string) {
    const schema = `provix_isp_${providerSlug}`;
    const [contract] = await this.dataSource.query(
      `SELECT co.*, cl.name as client_name, sp.name as plan_name, p.name as pop_name, n.name as nas_name FROM \`${schema}\`.\`contracts\` co LEFT JOIN \`${schema}\`.\`clients\` cl ON co.client_id = cl.id LEFT JOIN \`${schema}\`.\`service_plans\` sp ON co.service_plan_id = sp.id LEFT JOIN \`${schema}\`.\`pops\` p ON co.pop_id = p.id LEFT JOIN \`${schema}\`.\`nas\` n ON co.nas_id = n.id WHERE co.id = ?`, [id]
    );
    if (!contract) throw new NotFoundException('Contrato não encontrado');
    return contract;
  }

  async findByClient(providerSlug: string, clientId: string) {
    const schema = `provix_isp_${providerSlug}`;
    return this.dataSource.query(
      `SELECT co.*, sp.name as plan_name, p.name as pop_name, n.name as nas_name FROM \`${schema}\`.\`contracts\` co LEFT JOIN \`${schema}\`.\`service_plans\` sp ON co.service_plan_id = sp.id LEFT JOIN \`${schema}\`.\`pops\` p ON co.pop_id = p.id LEFT JOIN \`${schema}\`.\`nas\` n ON co.nas_id = n.id WHERE co.client_id = ? ORDER BY co.created_at DESC`, [clientId]
    );
  }

  async create(providerSlug: string, dto: CreateContractDto) {
    const schema = `provix_isp_${providerSlug}`;
    const id = uuidv4();

    try {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`contracts\` (id, type, client_id, service_plan_id, pop_id, nas_id, pppoe_username, pppoe_password, mac_address, price, portador, payment_method, due_day, start_date, end_date, installation_address, billing_address, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'inactive')`,
        [id, dto.type, dto.clientId, dto.servicePlanId, dto.popId || null, dto.nasId || null, dto.pppoeUsername || null, dto.pppoePassword || null, dto.macAddress || null, dto.price, dto.portador || null, dto.paymentMethod, dto.dueDay, dto.startDate, dto.endDate || null, dto.installationAddress || null, dto.billingAddress || null, dto.notes || null]
      );
    } catch (error: any) {
      if (error.errno === 1062) throw new ConflictException('Contrato duplicado.');
      throw error;
    }

    // Comodato
    if (dto.type === 'residencial_comodato' && dto.comodato) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`comodatos\` (id, contract_id, client_id, equipment_type, brand, model, serial_number, mac_address, delivered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [uuidv4(), id, dto.clientId, dto.comodato.equipmentType, dto.comodato.brand || null, dto.comodato.model || null, dto.comodato.serialNumber || null, dto.comodato.macAddress || null, dto.comodato.deliveredAt || null]
      );
    }

    // Mikrotik integration
    if (dto.nasId && dto.pppoeUsername && dto.pppoePassword) {
      try {
        const nas = await this.getNas(providerSlug, dto.nasId);
        if (nas && nas.type === 'mikrotik_api' && nas.password_encrypted) {
          const password = this.decryptPassword(nas.password_encrypted);
          const planProfile = await this.getPlanProfile(providerSlug, dto.servicePlanId);
          await this.mikrotikService.createPppoeSecret(nas.host, nas.port, nas.username, password, dto.pppoeUsername, dto.pppoePassword, planProfile);
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_synced = 1 WHERE id = ?`, [id]);
        }
      } catch (e: any) {
        await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [e.message, id]);
      }
    }

    // Auto-generate service order
    let osId = null;
    try {
      const os = await this.serviceOrdersService.create(providerSlug, {
        contractId: id,
        clientId: dto.clientId,
        type: 'instalacao',
        priority: 'normal',
        technicianId: dto.technicianId,
        technicianName: dto.technicianName,
        scheduledAt: dto.scheduledAt,
        notes: dto.osNotes,
      });
      osId = os.id;
    } catch (e) {}

    const contract = await this.findOne(providerSlug, id);
    return { ...contract, osId };
  }

  async update(providerSlug: string, id: string, dto: UpdateContractDto, logContext?: LogContext) {
    const schema = `provix_isp_${providerSlug}`;
    const contract = await this.findOne(providerSlug, id);
    const fields: string[] = [];
    const values: any[] = [];
    if (dto.price !== undefined) { fields.push('price = ?'); values.push(dto.price); }
    if (dto.dueDay !== undefined) { fields.push('due_day = ?'); values.push(dto.dueDay); }
    if (dto.pppoeUsername !== undefined) { fields.push('pppoe_username = ?'); values.push(dto.pppoeUsername); }
    if (dto.pppoePassword !== undefined) { fields.push('pppoe_password = ?'); values.push(dto.pppoePassword); }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }
    if (dto.status) { fields.push('status = ?'); values.push(dto.status); }
    if (fields.length > 0) { values.push(id); await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET ${fields.join(', ')} WHERE id = ?`, values); }

    if (dto.pppoeUsername !== undefined && dto.pppoeUsername !== contract.pppoe_username) {
      await this.activityLogsService.log(providerSlug, {
        clientId: contract.client_id,
        contractId: id,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: `Contrato #${id.slice(0, 8)}`,
        action: `Login PPPoE alterado para: ${dto.pppoeUsername}`,
        ipAddress: logContext?.ipAddress,
      });
    }

    return this.findOne(providerSlug, id);
  }

  async suspendContract(providerSlug: string, contractId: string, logContext?: LogContext) {
    const schema = `provix_isp_${providerSlug}`;
    const contract = await this.findOne(providerSlug, contractId);
    if (contract.status !== 'active') {
      throw new BadRequestException('Contrato não encontrado ou não está ativo');
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET status = 'suspended', updated_at = NOW() WHERE id = ?`,
      [contractId],
    );

    let mikrotikWarning: string | undefined;
    try {
      const result = await this.applyMikrotik(providerSlug, contract, async (nas, password) => {
        await this.mikrotikService.ensureSuspensionSetup(nas.host, nas.port, nas.username, password);
        await this.mikrotikService.changePppoeProfile(
          nas.host,
          nas.port,
          nas.username,
          password,
          contract.pppoe_username,
          MIKROTIK_SUSPENDED_PROFILE,
        );
        await this.mikrotikService.terminateSession(
          nas.host,
          nas.port,
          nas.username,
          password,
          contract.pppoe_username,
        );
      });
      if (!result.applied) {
        mikrotikWarning = result.warning;
        await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [result.warning, contractId]);
      } else {
        await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = NULL WHERE id = ?`, [contractId]);
        try {
          const nas = await this.getNasForContract(providerSlug, contract);
          if (nas?.password_encrypted) {
            const password = this.decryptPassword(nas.password_encrypted);
            await this.pppoeService.recordSuspensionSession(
              providerSlug,
              contractId,
              contract.pppoe_username,
              { id: nas.id, host: nas.host, port: nas.port, username: nas.username },
              password,
            );
          }
        } catch (logErr: any) {
          console.error('[Suspensão] Erro ao registrar log PPPoE:', logErr.message);
        }
      }
    } catch (e: any) {
      mikrotikWarning = e.message;
      await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [e.message, contractId]);
    }

    await this.activityLogsService.log(providerSlug, {
      clientId: contract.client_id,
      contractId,
      application: 'provix',
      userId: logContext?.userId,
      userName: logContext?.userName,
      relatedObject: `Contrato #${contractId.slice(0, 8)}`,
      action: 'Contrato suspenso — profile PPPoE alterado para suspenso no Mikrotik',
      ipAddress: logContext?.ipAddress,
    });

    const updated = await this.findOne(providerSlug, contractId);
    return {
      message: mikrotikWarning
        ? 'Contrato suspenso no sistema, mas houve problema no Mikrotik'
        : 'Contrato suspenso com sucesso',
      status: 'suspended',
      mikrotikWarning,
      ...updated,
    };
  }

  async reactivateContract(providerSlug: string, contractId: string, logContext?: LogContext) {
    const schema = `provix_isp_${providerSlug}`;
    const contract = await this.findOne(providerSlug, contractId);
    if (contract.status !== 'suspended') {
      throw new BadRequestException('Contrato não encontrado ou não está suspenso');
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`contracts\` SET status = 'active', updated_at = NOW() WHERE id = ?`,
      [contractId],
    );

    let mikrotikWarning: string | undefined;
    try {
      const originalProfile = await this.getPlanProfile(providerSlug, contract.service_plan_id);
      const result = await this.applyMikrotik(providerSlug, contract, async (nas, password) => {
        await this.mikrotikService.reactivatePppoeSecret(
          nas.host,
          nas.port,
          nas.username,
          password,
          contract.pppoe_username,
          originalProfile,
        );
      });
      if (!result.applied) {
        mikrotikWarning = result.warning;
        await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [result.warning, contractId]);
      } else {
        await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = NULL WHERE id = ?`, [contractId]);
        try {
          await this.pppoeService.recordReactivationSession(providerSlug, contractId);
        } catch (logErr: any) {
          console.error('[Reativação] Erro ao registrar log PPPoE:', logErr.message);
        }
      }
    } catch (e: any) {
      mikrotikWarning = e.message;
      await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [e.message, contractId]);
    }

    await this.activityLogsService.log(providerSlug, {
      clientId: contract.client_id,
      contractId,
      application: 'provix',
      userId: logContext?.userId,
      userName: logContext?.userName,
      relatedObject: `Contrato #${contractId.slice(0, 8)}`,
      action: 'Contrato reativado',
      ipAddress: logContext?.ipAddress,
    });

    const updated = await this.findOne(providerSlug, contractId);
    return {
      message: mikrotikWarning
        ? 'Contrato reativado no sistema, mas houve problema no Mikrotik'
        : 'Contrato reativado com sucesso',
      status: 'active',
      mikrotikWarning,
      ...updated,
    };
  }

  private async generateAutoBoletoIfConfigured(
    providerSlug: string,
    contractId: string,
    userId?: string,
  ) {
    const schema = `provix_isp_${providerSlug}`;

    const [gatewayConfig] = await this.dataSource.query(
      `
      SELECT gateway, auto_boleto, auto_boleto_months
      FROM \`${schema}\`.gateway_configs
      WHERE active = 1 AND auto_boleto = 1
      LIMIT 1
    `,
    );

    if (!gatewayConfig) return;

    if (userId) {
      const [user] = await this.dataSource.query(
        `SELECT role FROM \`${schema}\`.isp_users WHERE id = ? AND is_active = 1`,
        [userId],
      );
      if (!user || !['admin', 'financial'].includes(user.role)) return;
    }

    const [contract] = await this.dataSource.query(
      `
      SELECT ct.*, sp.price AS amount, sp.name AS plan_name
      FROM \`${schema}\`.contracts ct
      JOIN \`${schema}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    if (!contract) return;

    const months = gatewayConfig.auto_boleto_months === 12 ? 12 : 6;
    const amount = parseFloat(contract.amount || contract.price || 0);

    for (let i = 0; i < months; i++) {
      const dueDate = new Date();
      dueDate.setMonth(dueDate.getMonth() + i);
      if (contract.due_day) {
        const lastDay = new Date(dueDate.getFullYear(), dueDate.getMonth() + 1, 0).getDate();
        dueDate.setDate(Math.min(contract.due_day, lastDay));
      }
      const dueDateStr = dueDate.toISOString().split('T')[0];
      const refMonth = `${dueDate.getFullYear()}-${String(dueDate.getMonth() + 1).padStart(2, '0')}`;

      const invoiceId = uuidv4();
      try {
        await this.dataSource.query(
          `
          INSERT INTO \`${schema}\`.invoices
            (id, contract_id, client_id, reference_month, amount, discount, fine, interest,
             total, status, due_date)
          VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, 'pending', ?)
        `,
          [invoiceId, contractId, contract.client_id, refMonth, amount, amount, dueDateStr],
        );

        if (gatewayConfig.gateway === 'asaas') {
          await this.asaasService.generateBoleto(providerSlug, invoiceId);
        } else if (gatewayConfig.gateway === 'efi') {
          await this.efiService.generateBoleto(providerSlug, invoiceId);
        }
      } catch (err: any) {
        console.error(`Erro ao gerar boleto automatico fatura ${invoiceId}: ${err.message}`);
      }
    }
  }

  async updateStatus(providerSlug: string, id: string, status: string, logContext?: LogContext) {
    const contract = await this.findOne(providerSlug, id);
    const wasInactive = contract.status === 'inactive';

    if (status === 'suspended' && contract.status === 'active') {
      return this.suspendContract(providerSlug, id, logContext);
    }
    if (status === 'active' && contract.status === 'suspended') {
      return this.reactivateContract(providerSlug, id, logContext);
    }

    const schema = `provix_isp_${providerSlug}`;

    if (status === 'active' && contract.status === 'inactive' && contract.pppoe_username) {
      try {
        const result = await this.applyMikrotik(providerSlug, contract, async (nas, password) => {
          await this.mikrotikService.enablePppoeSecret(nas.host, nas.port, nas.username, password, contract.pppoe_username);
        });
        if (!result.applied) {
          await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [result.warning, id]);
        }
      } catch (e: any) {
        await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET mikrotik_sync_error = ? WHERE id = ?`, [e.message, id]);
      }
    }

    await this.dataSource.query(`UPDATE \`${schema}\`.\`contracts\` SET status = ?, updated_at = NOW() WHERE id = ?`, [status, id]);

    if (status === 'active' && wasInactive) {
      await this.generateAutoBoletoIfConfigured(providerSlug, id, logContext?.userId);
    }

    return this.findOne(providerSlug, id);
  }
}
