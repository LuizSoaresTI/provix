import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { RouterOSAPI } from 'node-routeros';

export const MIKROTIK_SUSPENDED_PROFILE = 'suspenso';
export const MIKROTIK_BLOCKING_POOL = 'bloqueio';

type MikrotikRow = Record<string, string>;

@Injectable()
export class MikrotikService {
  private readonly logger = new Logger(MikrotikService.name);

  private async connect(host: string, port: number, username: string, password: string): Promise<RouterOSAPI> {
    const api = new RouterOSAPI({ host, port, user: username, password, timeout: 15 });
    try {
      await api.connect();
      return api;
    } catch (error: any) {
      throw new BadRequestException(`Nao foi possivel conectar ao Mikrotik: ${error.message}`);
    }
  }

  private async writeAll(api: RouterOSAPI, path: string): Promise<MikrotikRow[]> {
    try {
      const rows = await api.write(path);
      return Array.isArray(rows) ? rows : [];
    } catch (error: any) {
      throw new BadRequestException(`Erro Mikrotik ${path}: ${error.message}`);
    }
  }

  /** Evita filtros ?name= no RouterOS, que retornam !empty e derrubam node-routeros. */
  private async findByName(api: RouterOSAPI, path: string, name: string): Promise<MikrotikRow | null> {
    const rows = await this.writeAll(api, path);
    const target = name.trim().toLowerCase();
    return rows.find((row) => (row.name || '').toLowerCase() === target) || null;
  }

  private async closeApi(api?: RouterOSAPI): Promise<void> {
    if (!api) return;
    try {
      api.close();
    } catch {
      // ignore
    }
  }

  async testConnection(host: string, port: number, username: string, password: string) {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const result = await this.writeAll(api, '/system/identity/print');
      return { success: true, message: 'Conexao bem-sucedida', identity: result[0]?.name || 'Desconhecido' };
    } catch (error: any) {
      return { success: false, message: error.message };
    } finally {
      await this.closeApi(api);
    }
  }

  /** @deprecated Use ensureBlockingPool + ensureSuspendedProfile */
  async createBlockingProfile(host: string, port: number, username: string, password: string, _profileName?: string, _blockingPool?: string) {
    await this.ensureBlockingPool(host, port, username, password);
    await this.ensureSuspendedProfile(host, port, username, password);
  }

  async ensureBlockingPool(host: string, port: number, username: string, password: string): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const pool = await this.findByName(api, '/ip/pool/print', MIKROTIK_BLOCKING_POOL);
      if (pool) return;

      await api.write('/ip/pool/add', [
        `=name=${MIKROTIK_BLOCKING_POOL}`,
        '=ranges=10.24.0.2-10.24.3.254',
        '=comment=Pool de bloqueio - gerado pelo Provix',
      ]);
      this.logger.log(`IP Pool '${MIKROTIK_BLOCKING_POOL}' criado em ${host}`);
    } catch (error: any) {
      this.logger.error(`Erro ao criar pool bloqueio em ${host}: ${error.message}`);
      throw error;
    } finally {
      await this.closeApi(api);
    }
  }

  async ensureSuspendedProfile(host: string, port: number, username: string, password: string): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const profile = await this.findByName(api, '/ppp/profile/print', MIKROTIK_SUSPENDED_PROFILE);
      if (profile) return;

      await api.write('/ppp/profile/add', [
        `=name=${MIKROTIK_SUSPENDED_PROFILE}`,
        '=local-address=10.24.0.1',
        `=remote-address=${MIKROTIK_BLOCKING_POOL}`,
        '=rate-limit=512k/512k',
        '=comment=Perfil de suspensao - gerado pelo Provix',
      ]);
      this.logger.log(`Perfil '${MIKROTIK_SUSPENDED_PROFILE}' criado em ${host}`);
    } catch (error: any) {
      this.logger.error(`Erro ao criar perfil suspenso em ${host}: ${error.message}`);
      throw error;
    } finally {
      await this.closeApi(api);
    }
  }

  async ensureSuspensionSetup(host: string, port: number, username: string, password: string): Promise<void> {
    await this.ensureBlockingPool(host, port, username, password);
    await this.ensureSuspendedProfile(host, port, username, password);
  }

  async ensurePlanProfile(
    host: string,
    port: number,
    username: string,
    password: string,
    profileName: string,
    rateLimit?: string,
  ): Promise<void> {
    const profile = profileName?.trim() || 'default';
    if (profile === 'default') return;

    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const existing = await this.findByName(api, '/ppp/profile/print', profile);
      if (existing) return;

      const args = [`=name=${profile}`, '=comment=Profile gerado pelo Provix'];
      if (rateLimit) args.push(`=rate-limit=${rateLimit}`);
      await api.write('/ppp/profile/add', args);
      this.logger.log(`Perfil PPPoE '${profile}' criado em ${host}`);
    } catch (error: any) {
      this.logger.error(`Erro ao criar perfil '${profile}' em ${host}: ${error.message}`);
      throw error;
    } finally {
      await this.closeApi(api);
    }
  }

  async syncPlans(
    host: string,
    port: number,
    username: string,
    password: string,
    plans: Array<{ name: string; downloadMbps: number; uploadMbps: number; mikrotikProfile?: string | null }>,
  ) {
    let api: RouterOSAPI | undefined;
    const errors: string[] = [];
    let synced = 0;

    try {
      api = await this.connect(host, port, username, password);
      const allProfiles = await this.writeAll(api, '/ppp/profile/print');

      for (const plan of plans) {
        try {
          const profileName = plan.mikrotikProfile?.trim()
            || plan.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
          const rateLimit = `${plan.downloadMbps}M/${plan.uploadMbps}M`;
          const existing = allProfiles.find(
            (row) => (row.name || '').toLowerCase() === profileName.toLowerCase(),
          );

          if (existing) {
            await api.write('/ppp/profile/set', [`=.id=${existing['.id']}`, `=rate-limit=${rateLimit}`]);
          } else {
            await api.write('/ppp/profile/add', [`=name=${profileName}`, `=rate-limit=${rateLimit}`]);
            allProfiles.push({ name: profileName, '.id': profileName });
          }
          synced++;
        } catch (err: any) {
          errors.push(`${plan.name}: ${err.message}`);
        }
      }
    } catch (error: any) {
      throw new BadRequestException(error.message || 'Falha ao sincronizar planos no Mikrotik');
    } finally {
      await this.closeApi(api);
    }

    return { synced, errors, message: `${synced} plano(s) sincronizado(s)${errors.length ? `, ${errors.length} erro(s)` : ''}` };
  }

  async getActiveSession(host: string, port: number, username: string, password: string, pppoeLogin: string) {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const sessions = await this.writeAll(api, '/ppp/active/print');
      const login = pppoeLogin.trim().toLowerCase();
      const session = sessions.find((s) => (s.name || '').toLowerCase() === login);
      if (!session) return { online: false };

      return {
        online: true,
        uptime: session.uptime,
        address: session.address,
        macAddress: session['caller-id'],
        download: session['bytes-in'],
        upload: session['bytes-out'],
        profile: session.profile,
        service: session.service,
        sessionId: session['.id'],
      };
    } catch {
      return { online: false };
    } finally {
      await this.closeApi(api);
    }
  }

  async listSecrets(host: string, port: number, username: string, password: string) {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      return this.writeAll(api, '/ppp/secret/print');
    } finally {
      await this.closeApi(api);
    }
  }

  async disconnectSession(host: string, port: number, username: string, password: string, pppoeLogin: string) {
    return this.terminateSession(host, port, username, password, pppoeLogin);
  }

  async terminateSession(host: string, port: number, username: string, password: string, pppoeLogin: string): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const sessions = await this.writeAll(api, '/ppp/active/print');
      const login = pppoeLogin.trim().toLowerCase();
      const session = sessions.find((s) => (s.name || '').toLowerCase() === login);
      if (session) {
        await api.write('/ppp/active/remove', [`=.id=${session['.id']}`]);
        this.logger.log(`Sessao de '${pppoeLogin}' derrubada em ${host}`);
      }
    } catch (error: any) {
      this.logger.warn(`Aviso ao derrubar sessao de '${pppoeLogin}': ${error.message}`);
    } finally {
      await this.closeApi(api);
    }
  }

  private async findPppoeSecret(api: RouterOSAPI, pppoeLogin: string): Promise<MikrotikRow | null> {
    const login = pppoeLogin.trim().toLowerCase();
    const all = await this.writeAll(api, '/ppp/secret/print');
    return all.find((s) => (s.name || '').toLowerCase() === login) || null;
  }

  async changePppoeProfile(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    profile: string,
    rateLimit?: string,
  ): Promise<void> {
    if (profile === MIKROTIK_SUSPENDED_PROFILE) {
      await this.ensureSuspensionSetup(host, port, username, password);
    } else {
      await this.ensurePlanProfile(host, port, username, password, profile, rateLimit);
    }

    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const secret = await this.findPppoeSecret(api, pppoeLogin);
      if (!secret) {
        throw new BadRequestException(`Secret PPPoE '${pppoeLogin}' nao encontrado no Mikrotik`);
      }
      await api.write('/ppp/secret/set', [`=.id=${secret['.id']}`, `=profile=${profile}`]);
      this.logger.log(`Profile do secret '${pppoeLogin}' alterado para '${profile}' no ${host}`);
    } finally {
      await this.closeApi(api);
    }
  }

  async syncPppoeSecret(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    pppoePassword: string,
    profileName: string,
    rateLimit?: string,
    enable = true,
  ): Promise<void> {
    await this.ensureSuspensionSetup(host, port, username, password);
    const profile = profileName?.trim() || 'default';
    await this.ensurePlanProfile(host, port, username, password, profile, rateLimit);

    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const secret = await this.findPppoeSecret(api, pppoeLogin);
      if (!secret) {
        await api.write('/ppp/secret/add', [
          `=name=${pppoeLogin}`,
          `=password=${pppoePassword}`,
          `=profile=${profile}`,
          '=service=pppoe',
          `=disabled=${enable ? 'no' : 'yes'}`,
        ]);
        this.logger.log(`Secret PPPoE '${pppoeLogin}' criado em ${host} (profile=${profile})`);
        return;
      }

      await api.write('/ppp/secret/set', [
        `=.id=${secret['.id']}`,
        `=password=${pppoePassword}`,
        `=profile=${profile}`,
        `=disabled=${enable ? 'no' : 'yes'}`,
      ]);
      this.logger.log(`Secret PPPoE '${pppoeLogin}' atualizado em ${host} (profile=${profile})`);
    } finally {
      await this.closeApi(api);
    }
  }

  async createPppoeSecret(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    pppoePassword: string,
    profileName: string,
    rateLimit?: string,
  ) {
    await this.syncPppoeSecret(host, port, username, password, pppoeLogin, pppoePassword, profileName, rateLimit, false);
  }

  async enablePppoeSecret(host: string, port: number, username: string, password: string, pppoeLogin: string) {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const secret = await this.findPppoeSecret(api, pppoeLogin);
      if (!secret) return;
      await api.write('/ppp/secret/set', [`=.id=${secret['.id']}`, '=disabled=no']);
    } finally {
      await this.closeApi(api);
    }
  }

  async updatePppoeCredentials(
    host: string,
    port: number,
    username: string,
    password: string,
    oldLogin: string,
    newLogin: string,
    newPassword: string,
  ): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const secret = await this.findPppoeSecret(api, oldLogin);
      if (!secret) {
        throw new BadRequestException(`Secret PPPoE '${oldLogin}' nao encontrado no Mikrotik`);
      }
      try {
        await api.write('/ppp/secret/set', [
          `=.id=${secret['.id']}`,
          `=name=${newLogin}`,
          `=password=${newPassword}`,
          '=disabled=no',
        ]);
      } catch (error: any) {
        const msg = String(error?.message || '').toLowerCase();
        if (msg.includes('secret with the same name already exists')) {
          throw new BadRequestException(
            `Ja existe um secret PPPoE com o login '${newLogin}' no Mikrotik. Escolha outro login.`,
          );
        }
        throw error;
      }
      this.logger.log(`Credenciais PPPoE '${oldLogin}' atualizadas em ${host}`);
    } finally {
      await this.closeApi(api);
    }
    await this.terminateSession(host, port, username, password, oldLogin);
    if (newLogin.trim().toLowerCase() !== oldLogin.trim().toLowerCase()) {
      await this.terminateSession(host, port, username, password, newLogin);
    }
  }

  /** Suspende: apenas troca profile para `suspenso` (sem desabilitar secret nem derrubar sessao). */
  async suspendPppoeSecret(host: string, port: number, username: string, password: string, pppoeLogin: string, _blockingProfile?: string) {
    await this.changePppoeProfile(host, port, username, password, pppoeLogin, MIKROTIK_SUSPENDED_PROFILE);
  }

  /** Reativa: restaura profile do plano e derruba sessao para reconectar. */
  async reactivatePppoeSecret(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    originalProfile: string,
    rateLimit?: string,
  ) {
    const profile = originalProfile?.trim() || 'default';
    await this.changePppoeProfile(host, port, username, password, pppoeLogin, profile, rateLimit);
    await this.terminateSession(host, port, username, password, pppoeLogin);
  }

  async createRemoteNatRule(
    host: string,
    port: number,
    username: string,
    password: string,
    options: {
      dstAddress: string;
      externalPort: number;
      clientIp: string;
      devicePort: number;
      comment: string;
      durationMinutes: number;
    },
  ): Promise<void> {
    let api: RouterOSAPI | undefined;
    const scriptName = `provixrm${Date.now().toString(36).slice(-10)}`;

    const natArgs = (portKey: 'to-ports' | 'to-port') => [
      '=chain=dstnat',
      `=dst-address=${options.dstAddress}`,
      `=dst-port=${options.externalPort}`,
      '=protocol=tcp',
      '=action=dst-nat',
      `=to-addresses=${options.clientIp}`,
      `=${portKey}=${options.devicePort}`,
      `=comment=${options.comment}`,
    ];

    try {
      api = await this.connect(host, port, username, password);

      try {
        await api.write('/ip/firewall/nat/add', natArgs('to-ports'));
      } catch (natErr: any) {
        const msg = natErr?.message || String(natErr);
        if (/unknown parameter/i.test(msg)) {
          await api.write('/ip/firewall/nat/add', natArgs('to-port'));
        } else {
          throw natErr;
        }
      }

      try {
        const expires = new Date(Date.now() + options.durationMinutes * 60000);
        const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
        const startDate = `${months[expires.getMonth()]}/${String(expires.getDate()).padStart(2, '0')}/${expires.getFullYear()}`;
        const startTime = expires.toTimeString().slice(0, 8);
        const scriptSource = [
          `/ip firewall nat remove [find comment="${options.comment}"]`,
          `/system script remove [find name="${scriptName}"]`,
          `/system scheduler remove [find name="${scriptName}"]`,
        ].join('\n');

        await api.write('/system/script/add', [
          `=name=${scriptName}`,
          `=source=${scriptSource}`,
          `=comment=${options.comment}`,
        ]);

        await api.write('/system/scheduler/add', [
          `=name=${scriptName}`,
          `=start-date=${startDate}`,
          `=start-time=${startTime}`,
          '=interval=00:00:00',
          `=on-event=${scriptName}`,
          `=comment=${options.comment}`,
        ]);
      } catch (schedErr: any) {
        this.logger.warn(
          `NAT remoto criado, mas agendamento de remocao falhou em ${host}: ${schedErr?.message || schedErr}`,
        );
      }

      this.logger.log(
        `NAT remoto ${options.externalPort} -> ${options.clientIp}:${options.devicePort} em ${host} (${options.durationMinutes}min)`,
      );
    } finally {
      await this.closeApi(api);
    }
  }

  async removeRemoteNatRule(
    host: string,
    port: number,
    username: string,
    password: string,
    comment: string,
  ): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password);
      const rules = await this.writeAll(api, '/ip/firewall/nat/print');
      for (const rule of rules) {
        if ((rule.comment || '') === comment) {
          await api.write('/ip/firewall/nat/remove', [`=.id=${rule['.id']}`]);
        }
      }

      const schedulers = await this.writeAll(api, '/system/scheduler/print');
      for (const scheduler of schedulers) {
        if ((scheduler.comment || '') === comment) {
          await api.write('/system/scheduler/remove', [`=.id=${scheduler['.id']}`]);
        }
      }

      const scripts = await this.writeAll(api, '/system/script/print');
      for (const script of scripts) {
        if ((script.comment || '') === comment) {
          await api.write('/system/script/remove', [`=.id=${script['.id']}`]);
        }
      }
    } finally {
      await this.closeApi(api);
    }
  }

  resolvePlanProfile(nameOrProfile: string): string {
    if (!nameOrProfile) return 'default';
    const trimmed = nameOrProfile.trim();
    if (trimmed.includes('-') || /^[a-z0-9]+$/i.test(trimmed)) return trimmed;
    return trimmed.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') || 'default';
  }
}
