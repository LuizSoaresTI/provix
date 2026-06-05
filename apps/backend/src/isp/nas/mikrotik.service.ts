import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { RouterOSAPI } from 'node-routeros';

export const MIKROTIK_SUSPENDED_PROFILE = 'suspenso';
export const MIKROTIK_BLOCKING_POOL = 'bloqueio';

@Injectable()
export class MikrotikService {
  private readonly logger = new Logger(MikrotikService.name);

  private async connect(host: string, port: number, username: string, password: string): Promise<RouterOSAPI> {
    const api = new RouterOSAPI({ host, port, user: username, password, timeout: 10 });
    try { await api.connect(); return api; }
    catch (error) { throw new BadRequestException(`Não foi possível conectar ao Mikrotik: ${error.message}`); }
  }

  async testConnection(host: string, port: number, username: string, password: string) {
    let api: RouterOSAPI;
    try {
      api = await this.connect(host, port, username, password);
      const result = await api.write('/system/identity/print');
      return { success: true, message: 'Conexão bem-sucedida', identity: result[0]?.name || 'Desconhecido' };
    } catch (error) { return { success: false, message: error.message }; }
    finally { if (api) api.close(); }
  }

  /** @deprecated Use ensureBlockingPool + ensureSuspendedProfile */
  async createBlockingProfile(host: string, port: number, username: string, password: string, _profileName?: string, _blockingPool?: string) {
    await this.ensureBlockingPool(host, port, username, password);
    await this.ensureSuspendedProfile(host, port, username, password);
  }

  async ensureBlockingPool(host: string, port: number, username: string, password: string): Promise<void> {
    let api: RouterOSAPI;
    try {
      api = await this.connect(host, port, username, password);
      const pools = await api.write('/ip/pool/print', [`?name=${MIKROTIK_BLOCKING_POOL}`]);
      if (pools.length > 0) return;
      await api.write('/ip/pool/add', [
        `=name=${MIKROTIK_BLOCKING_POOL}`,
        '=ranges=10.24.0.2-10.24.3.254',
        '=comment=Pool de bloqueio - gerado pelo Provix',
      ]);
      this.logger.log(`IP Pool '${MIKROTIK_BLOCKING_POOL}' criado em ${host}`);
    } catch (error) {
      this.logger.error(`Erro ao criar pool bloqueio em ${host}: ${error.message}`);
      throw error;
    } finally {
      if (api) api.close();
    }
  }

  async ensureSuspendedProfile(host: string, port: number, username: string, password: string): Promise<void> {
    let api: RouterOSAPI;
    try {
      api = await this.connect(host, port, username, password);
      const profiles = await api.write('/ppp/profile/print', [`?name=${MIKROTIK_SUSPENDED_PROFILE}`]);
      if (profiles.length > 0) return;
      await api.write('/ppp/profile/add', [
        `=name=${MIKROTIK_SUSPENDED_PROFILE}`,
        '=local-address=10.24.0.1',
        `=remote-address=${MIKROTIK_BLOCKING_POOL}`,
        '=rate-limit=512k/512k',
        '=comment=Perfil de suspensão - gerado pelo Provix',
      ]);
      this.logger.log(`Perfil '${MIKROTIK_SUSPENDED_PROFILE}' criado em ${host}`);
    } catch (error) {
      this.logger.error(`Erro ao criar perfil suspenso em ${host}: ${error.message}`);
      throw error;
    } finally {
      if (api) api.close();
    }
  }

  async ensureSuspensionSetup(host: string, port: number, username: string, password: string): Promise<void> {
    await this.ensureBlockingPool(host, port, username, password);
    await this.ensureSuspendedProfile(host, port, username, password);
  }

  async syncPlans(host: string, port: number, username: string, password: string, plans: Array<{ name: string; downloadMbps: number; uploadMbps: number }>) {
    let api: RouterOSAPI;
    const errors: string[] = [];
    let synced = 0;
    try {
      api = await this.connect(host, port, username, password);
      for (const plan of plans) {
        try {
          const profileName = plan.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
          const rateLimit = `${plan.downloadMbps}M/${plan.uploadMbps}M`;
          const existing = await api.write('/ppp/profile/print', [`?name=${profileName}`]);
          if (existing.length > 0) {
            await api.write('/ppp/profile/set', [`=.id=${existing[0]['.id']}`, `=rate-limit=${rateLimit}`]);
          } else {
            await api.write('/ppp/profile/add', [`=name=${profileName}`, `=rate-limit=${rateLimit}`]);
          }
          synced++;
        } catch (err) { errors.push(`${plan.name}: ${err.message}`); }
      }
    } finally { if (api) api.close(); }
    return { synced, errors };
  }

  async getActiveSession(host: string, port: number, username: string, password: string, pppoeLogin: string) {
    let api: RouterOSAPI;
    try {
      api = await this.connect(host, port, username, password);
      const sessions = await api.write('/ppp/active/print', [`?name=${pppoeLogin}`]);
      if (sessions.length === 0) return { online: false };
      const s = sessions[0];
      return {
        online: true,
        uptime: s.uptime,
        address: s.address,
        macAddress: s['caller-id'],
        download: s['bytes-in'],
        upload: s['bytes-out'],
        profile: s.profile,
        service: s.service,
        sessionId: s['.id'],
      };
    } catch { return { online: false }; }
    finally { if (api) api.close(); }
  }

  async listSecrets(host: string, port: number, username: string, password: string) {
    let api: RouterOSAPI;
    try {
      api = await this.connect(host, port, username, password);
      return await api.write('/ppp/secret/print');
    } finally { if (api) api.close(); }
  }

  async disconnectSession(host: string, port: number, username: string, password: string, pppoeLogin: string) {
    return this.terminateSession(host, port, username, password, pppoeLogin);
  }

  async terminateSession(host: string, port: number, username: string, password: string, pppoeLogin: string): Promise<void> {
    let api: RouterOSAPI;
    try {
      api = await this.connect(host, port, username, password);
      const sessions = await api.write('/ppp/active/print', [`?name=${pppoeLogin}`]);
      if (sessions.length > 0) {
        await api.write('/ppp/active/remove', [`=.id=${sessions[0]['.id']}`]);
        this.logger.log(`Sessão de '${pppoeLogin}' derrubada em ${host}`);
      }
    } catch (error) {
      this.logger.warn(`Aviso ao derrubar sessão de '${pppoeLogin}': ${error.message}`);
    } finally {
      if (api) api.close();
    }
  }

  private async findPppoeSecret(api: RouterOSAPI, pppoeLogin: string): Promise<Record<string, string> | null> {
    const login = pppoeLogin.trim();
    let secrets = await api.write('/ppp/secret/print', [`?name=${login}`]);
    if (secrets.length > 0) return secrets[0];
    const all = await api.write('/ppp/secret/print');
    const match = all.find((s: Record<string, string>) => (s.name || '').toLowerCase() === login.toLowerCase());
    return match || null;
  }

  async changePppoeProfile(host: string, port: number, username: string, password: string, pppoeLogin: string, profile: string): Promise<void> {
    let api: RouterOSAPI;
    try {
      api = await this.connect(host, port, username, password);
      const secret = await this.findPppoeSecret(api, pppoeLogin);
      if (!secret) {
        throw new BadRequestException(`Secret PPPoE '${pppoeLogin}' não encontrado no Mikrotik`);
      }
      await api.write('/ppp/secret/set', [`=.id=${secret['.id']}`, `=profile=${profile}`]);
      this.logger.log(`Profile do secret '${pppoeLogin}' alterado para '${profile}' no ${host}`);
    } finally {
      if (api) api.close();
    }
  }

  async createPppoeSecret(host: string, port: number, username: string, password: string, pppoeLogin: string, pppoePassword: string, profileName: string) {
    let api: RouterOSAPI;
    try {
      api = await this.connect(host, port, username, password);
      const profile = this.resolvePlanProfile(profileName);
      const existing = await api.write('/ppp/secret/print', [`?name=${pppoeLogin}`]);
      if (existing.length > 0) return;
      await api.write('/ppp/secret/add', [`=name=${pppoeLogin}`, `=password=${pppoePassword}`, `=profile=${profile}`, `=service=pppoe`, `=disabled=yes`]);
    } finally { if (api) api.close(); }
  }

  async enablePppoeSecret(host: string, port: number, username: string, password: string, pppoeLogin: string) {
    let api: RouterOSAPI;
    try {
      api = await this.connect(host, port, username, password);
      const secrets = await api.write('/ppp/secret/print', [`?name=${pppoeLogin}`]);
      if (secrets.length === 0) return;
      await api.write('/ppp/secret/set', [`=.id=${secrets[0]['.id']}`, `=disabled=no`]);
    } finally { if (api) api.close(); }
  }

  /** Suspende: apenas troca profile para `suspenso` (sem desabilitar secret nem derrubar sessão). */
  async suspendPppoeSecret(host: string, port: number, username: string, password: string, pppoeLogin: string, _blockingProfile?: string) {
    await this.changePppoeProfile(host, port, username, password, pppoeLogin, MIKROTIK_SUSPENDED_PROFILE);
  }

  /** Reativa: restaura profile do plano e derruba sessão para reconectar. */
  async reactivatePppoeSecret(host: string, port: number, username: string, password: string, pppoeLogin: string, originalProfile: string) {
    const profile = originalProfile?.trim() || 'default';
    await this.changePppoeProfile(host, port, username, password, pppoeLogin, profile);
    await this.terminateSession(host, port, username, password, pppoeLogin);
  }

  resolvePlanProfile(nameOrProfile: string): string {
    if (!nameOrProfile) return 'default';
    const trimmed = nameOrProfile.trim();
    if (trimmed.includes('-') || /^[a-z0-9]+$/i.test(trimmed)) return trimmed;
    return trimmed.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') || 'default';
  }
}
