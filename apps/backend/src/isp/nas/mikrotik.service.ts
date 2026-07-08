import './mikrotik-routeros-patch';
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { RouterOSAPI } from 'node-routeros';

export const MIKROTIK_SUSPENDED_PROFILE = 'suspenso';
export const MIKROTIK_BLOCKING_POOL = 'bloqueio';

/** Service-name do servidor PPPoE no Mikrotik (ex: VLAN-1001-OLT-HW-NVC, internet). */
export function formatPppoeServerInterfaceLabel(serviceName: string): string {
  const trimmed = String(serviceName || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/^pppoe-server\s+/i, '');
}

/** Mikrotik PPP rate-limit = rx/tx (ponto de vista do roteador): rx = upload do cliente, tx = download do cliente. */
export function buildMikrotikRateLimit(downloadMbps: number, uploadMbps: number): string {
  return `${uploadMbps}M/${downloadMbps}M`;
}

type MikrotikRow = Record<string, string>;

export interface MikrotikVpnOptions {
  connection_type?: string;
  vpn_tunnel_ip?: string | null;
}

export interface MikrotikActiveSessionOnline {
  online: true;
  uptime?: string;
  address?: string;
  ipv6Address?: string | null;
  macAddress?: string;
  interfaceName?: string;
  serverInterface?: string;
  download?: string | number;
  upload?: string | number;
  profile?: string;
  service?: string;
  sessionId?: string;
  downloadBps?: number;
  uploadBps?: number;
}

export type MikrotikActiveSessionResult = { online: false } | MikrotikActiveSessionOnline;

@Injectable()
export class MikrotikService {
  private readonly logger = new Logger(MikrotikService.name);

  resolveConnectionHost(host: string, options?: MikrotikVpnOptions): string | null {
    const mode = options?.connection_type || 'direct';
    if (mode !== 'vpn') {
      return host;
    }
    const tunnelIp = options?.vpn_tunnel_ip?.trim();
    if (!tunnelIp) {
      this.logger.error(
        `Conexao Mikrotik VPN sem vpn_tunnel_ip configurado (host cadastrado: ${host})`,
      );
      return null;
    }
    return tunnelIp;
  }

  private async connect(
    host: string,
    port: number,
    username: string,
    password: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<RouterOSAPI> {
    const resolvedHost = this.resolveConnectionHost(host, vpnOptions);
    if (!resolvedHost) {
      throw new BadRequestException('Mikrotik VPN: IP do tunel nao configurado');
    }
    const api = new RouterOSAPI({ host: resolvedHost, port, user: username, password, timeout: 15 });
    try {
      await api.connect();
      return api;
    } catch (error: any) {
      throw new BadRequestException(`Nao foi possivel conectar ao Mikrotik: ${error.message}`);
    }
  }

  private formatMikrotikError(error: any): string {
    const errno = String(error?.errno || '').toUpperCase();
    const message = String(error?.message || '').trim();
    if (errno === 'UNKNOWNREPLY' || message.toLowerCase().includes('unknownreply')) {
      return 'Resposta inesperada do Mikrotik (UNKNOWNREPLY). Verifique conectividade VPN, versao do RouterOS e credenciais da API.';
    }
    return message || 'Erro ao comunicar com o Mikrotik';
  }

  private async safeApiWrite(api: RouterOSAPI, path: string, args?: string[]): Promise<void> {
    try {
      await api.write(path, args);
    } catch (error: any) {
      throw new BadRequestException(`Erro Mikrotik ${path}: ${this.formatMikrotikError(error)}`);
    }
  }

  private async writeAll(
    api: RouterOSAPI,
    path: string,
    args?: string[],
  ): Promise<MikrotikRow[]> {
    try {
      const rows = args?.length ? await api.write(path, args) : await api.write(path);
      return Array.isArray(rows) ? rows : [];
    } catch (error: any) {
      throw new BadRequestException(`Erro Mikrotik ${path}: ${this.formatMikrotikError(error)}`);
    }
  }

  /** Busca por nome com filtro ?name= (RouterOS retorna !empty se nao existir — tratado no patch). */
  private async findByName(api: RouterOSAPI, path: string, name: string): Promise<MikrotikRow | null> {
    const target = name.trim();
    const rows = await this.writeAll(api, path, [`?name=${target}`]);
    if (rows.length > 0) {
      return rows[0];
    }
    const all = await this.writeAll(api, path);
    const targetLower = target.toLowerCase();
    return all.find((row) => (row.name || '').toLowerCase() === targetLower) || null;
  }

  private async closeApi(api?: RouterOSAPI): Promise<void> {
    if (!api) return;
    try {
      api.close();
    } catch {
      // ignore
    }
  }

  async testConnection(
    host: string,
    port: number,
    username: string,
    password: string,
    vpnOptions?: MikrotikVpnOptions,
  ) {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      const result = await this.writeAll(api, '/system/identity/print');
      return { success: true, message: 'Conexao bem-sucedida', identity: result[0]?.name || 'Desconhecido' };
    } catch (error: any) {
      return { success: false, message: error.message };
    } finally {
      await this.closeApi(api);
    }
  }

  /** @deprecated Use ensureBlockingPool + ensureSuspendedProfile */
  async createBlockingProfile(
    host: string,
    port: number,
    username: string,
    password: string,
    _profileName?: string,
    _blockingPool?: string,
    vpnOptions?: MikrotikVpnOptions,
  ) {
    await this.ensureBlockingPool(host, port, username, password, vpnOptions);
    await this.ensureSuspendedProfile(host, port, username, password, vpnOptions);
  }

  async ensureBlockingPool(
    host: string,
    port: number,
    username: string,
    password: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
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

  async ensureSuspendedProfile(
    host: string,
    port: number,
    username: string,
    password: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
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

  async ensureSuspensionSetup(
    host: string,
    port: number,
    username: string,
    password: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<void> {
    await this.ensureBlockingPool(host, port, username, password, vpnOptions);
    await this.ensureSuspendedProfile(host, port, username, password, vpnOptions);
  }

  async ensurePlanProfile(
    host: string,
    port: number,
    username: string,
    password: string,
    profileName: string,
    rateLimit?: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<void> {
    const profile = profileName?.trim() || 'default';
    if (profile === 'default') return;

    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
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
    vpnOptions?: MikrotikVpnOptions,
  ) {
    let api: RouterOSAPI | undefined;
    const errors: string[] = [];
    let synced = 0;

    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      const allProfiles = await this.writeAll(api, '/ppp/profile/print');

      for (const plan of plans) {
        try {
          const profileName = plan.mikrotikProfile?.trim()
            || plan.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
          const rateLimit = buildMikrotikRateLimit(plan.downloadMbps, plan.uploadMbps);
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

  private parseMikrotikNumber(value: string | number | undefined): number {
    if (value === undefined || value === null || value === '') return 0;
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  private async tryWriteAll(
    api: RouterOSAPI,
    path: string,
    args?: string[],
  ): Promise<MikrotikRow[]> {
    try {
      return await this.writeAll(api, path, args);
    } catch (error: any) {
      this.logger.warn(`Mikrotik ${path} ignorado: ${error?.message || error}`);
      return [];
    }
  }

  private buildBasicActiveSession(session: MikrotikRow): MikrotikActiveSessionOnline {
    const interfaceName = this.resolvePppoeClientInterface(session);
    return {
      online: true,
      uptime: session.uptime,
      address: session.address,
      ipv6Address: null,
      macAddress: session['caller-id'],
      interfaceName,
      download: session['bytes-in'],
      upload: session['bytes-out'],
      profile: session.profile,
      service: session.service,
      sessionId: session['.id'],
      downloadBps: 0,
      uploadBps: 0,
    };
  }

  /** Interface dinamica do cliente PPPoE (ex: <pppoe-login>). */
  private resolvePppoeClientInterface(session: MikrotikRow): string {
    const fromSession = String(session.interface || session['interface-name'] || '').trim();
    if (fromSession) return fromSession;
    const login = String(session.name || '').trim();
    if (!login) return '';
    return `<pppoe-${login}>`;
  }

  private async resolvePppoeServerInterface(api: RouterOSAPI, pppoeLogin: string): Promise<string> {
    const login = pppoeLogin.trim().toLowerCase();
    const bindings = await this.tryWriteAll(api, '/interface/pppoe-server/print');
    for (const binding of bindings) {
      const user = String(binding.user || '').trim().toLowerCase();
      if (user !== login) continue;
      const serviceName = String(binding.service || binding['service-name'] || '').trim();
      if (serviceName) return formatPppoeServerInterfaceLabel(serviceName);
    }
    return '';
  }

  private async resolveSessionProfile(
    api: RouterOSAPI,
    pppoeLogin: string,
    session: MikrotikRow,
    profileByLogin?: Map<string, string>,
  ): Promise<string | undefined> {
    const fromActive = String(session.profile || '').trim();
    if (fromActive) return fromActive;
    const cached = profileByLogin?.get(pppoeLogin.trim().toLowerCase());
    if (cached) return cached;
    try {
      const secret = await this.findByName(api, '/ppp/secret/print', pppoeLogin);
      const fromSecret = String(secret?.profile || '').trim();
      return fromSecret || undefined;
    } catch {
      return undefined;
    }
  }

  private async resolveIpv6Address(
    api: RouterOSAPI,
    interfaceName: string,
    session: MikrotikRow,
  ): Promise<string | null> {
    const fromActive = String(session['ipv6-address'] || session['ipv6-addresses'] || '').trim();
    if (fromActive) return fromActive.split(',')[0].trim();
    if (!interfaceName) return null;
    try {
      const rows = await this.tryWriteAll(api, '/ipv6/address/print', [`?interface=${interfaceName}`]);
      for (const row of rows) {
        if (row.disabled === 'true') continue;
        const addr = String(row.address || '').trim();
        if (addr && !addr.toLowerCase().startsWith('fe80')) return addr;
      }
    } catch {
      /* IPv6 pode nao estar habilitado no NAS */
    }
    return null;
  }

  private async readInterfaceTrafficBps(
    api: RouterOSAPI,
    interfaceName: string,
  ): Promise<{ downloadBps: number; uploadBps: number }> {
    if (!interfaceName) return { downloadBps: 0, uploadBps: 0 };
    try {
      const rows = await api.write('/interface/monitor-traffic', [
        `=interface=${interfaceName}`,
        '=once=',
      ]);
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) return { downloadBps: 0, uploadBps: 0 };
      const rx = this.parseMikrotikNumber(row['rx-bits-per-second']);
      const tx = this.parseMikrotikNumber(row['tx-bits-per-second']);
      return { downloadBps: tx, uploadBps: rx };
    } catch {
      return { downloadBps: 0, uploadBps: 0 };
    }
  }

  private async enrichPppActiveSession(
    api: RouterOSAPI,
    session: MikrotikRow,
    pppoeLogin: string,
  ): Promise<MikrotikActiveSessionOnline> {
    const result = this.buildBasicActiveSession(session);

    try {
      const serverInterface = await this.resolvePppoeServerInterface(api, pppoeLogin);
      if (serverInterface) result.serverInterface = serverInterface;
    } catch {
      /* opcional */
    }

    try {
      const profile = await this.resolveSessionProfile(api, pppoeLogin, session);
      if (profile) result.profile = profile;
    } catch {
      /* opcional */
    }

    try {
      result.ipv6Address = await this.resolveIpv6Address(api, result.interfaceName || '', session);
    } catch {
      /* opcional */
    }

    return result;
  }

  async getActiveSession(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<MikrotikActiveSessionResult> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      const sessions = await this.writeAll(api, '/ppp/active/print');
      const login = pppoeLogin.trim().toLowerCase();
      const session = sessions.find((s) => (s.name || '').toLowerCase() === login);
      if (!session) return { online: false };

      try {
        return await this.enrichPppActiveSession(api, session, pppoeLogin);
      } catch (error: any) {
        this.logger.warn(
          `Enriquecimento PPPoE falhou para ${pppoeLogin}, retornando sessao basica: ${error?.message || error}`,
        );
        return this.buildBasicActiveSession(session);
      }
    } catch (error: any) {
      this.logger.warn(`getActiveSession falhou para ${pppoeLogin}: ${error?.message || error}`);
      return { online: false };
    } finally {
      await this.closeApi(api);
    }
  }

  /** Lista todas as sessoes PPPoE ativas no NAS (uma unica chamada /ppp/active/print). */
  async listActivePppoeSessions(
    host: string,
    port: number,
    username: string,
    password: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<
    Array<{
      pppoeLogin: string;
      address?: string;
      macAddress?: string;
      download?: string;
      upload?: string;
      profile?: string;
      service?: string;
      interfaceName?: string;
    }>
  > {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      const sessions = await this.writeAll(api, '/ppp/active/print');
      const pppoeServerBindings = await this.writeAll(api, '/interface/pppoe-server/print');
      const secrets = await this.writeAll(api, '/ppp/secret/print');
      const serverLabelByLogin = new Map<string, string>();
      const profileByLogin = new Map<string, string>();
      for (const binding of pppoeServerBindings) {
        const login = String(binding.user || '').trim().toLowerCase();
        const serviceName = String(binding.service || binding['service-name'] || '').trim();
        if (login && serviceName) {
          serverLabelByLogin.set(login, formatPppoeServerInterfaceLabel(serviceName));
        }
      }
      for (const secret of secrets) {
        const login = String(secret.name || '').trim().toLowerCase();
        const profile = String(secret.profile || '').trim();
        if (login && profile) profileByLogin.set(login, profile);
      }

      return sessions
        .map((session) => {
          const pppoeLogin = String(session.name || '').trim();
          const loginKey = pppoeLogin.toLowerCase();
          const clientInterface = this.resolvePppoeClientInterface(session);
          return {
            pppoeLogin,
            address: session.address,
            macAddress: session['caller-id'],
            download: session['bytes-in'],
            upload: session['bytes-out'],
            profile:
              String(session.profile || '').trim() ||
              profileByLogin.get(loginKey) ||
              undefined,
            service: session.service,
            interfaceName: clientInterface || serverLabelByLogin.get(loginKey),
            serverInterface: serverLabelByLogin.get(loginKey),
          };
        })
        .filter((session) => session.pppoeLogin.length > 0);
    } finally {
      await this.closeApi(api);
    }
  }

  async listSecrets(
    host: string,
    port: number,
    username: string,
    password: string,
    vpnOptions?: MikrotikVpnOptions,
  ) {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      return this.writeAll(api, '/ppp/secret/print');
    } finally {
      await this.closeApi(api);
    }
  }

  async disconnectSession(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    vpnOptions?: MikrotikVpnOptions,
  ) {
    return this.terminateSession(host, port, username, password, pppoeLogin, vpnOptions);
  }

  async terminateSession(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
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
    const login = pppoeLogin.trim();
    const queries = [login];
    if (login.toLowerCase() !== login) {
      queries.push(login.toLowerCase());
    }
    for (const name of queries) {
      const rows = await this.writeAll(api, '/ppp/secret/print', [`?name=${name}`]);
      if (rows.length > 0) {
        return rows[0];
      }
    }
    return null;
  }

  async changePppoeProfile(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    profile: string,
    rateLimit?: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<void> {
    if (profile === MIKROTIK_SUSPENDED_PROFILE) {
      await this.ensureSuspensionSetup(host, port, username, password, vpnOptions);
    } else {
      await this.ensurePlanProfile(host, port, username, password, profile, rateLimit, vpnOptions);
    }

    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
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
    vpnOptions?: MikrotikVpnOptions,
    remoteAddress?: string,
  ): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      await this.ensureSuspensionSetup(host, port, username, password, vpnOptions);
      const profile = profileName?.trim() || 'default';
      await this.ensurePlanProfile(host, port, username, password, profile, rateLimit, vpnOptions);
      const remoteProvided = remoteAddress !== undefined;
      const remote = remoteAddress?.trim() ?? '';

      api = await this.connect(host, port, username, password, vpnOptions);
      const secret = await this.findPppoeSecret(api, pppoeLogin);
      if (!secret) {
        const addArgs = [
          `=name=${pppoeLogin}`,
          `=password=${pppoePassword}`,
          `=profile=${profile}`,
          '=service=pppoe',
          `=disabled=${enable ? 'no' : 'yes'}`,
        ];
        if (remoteProvided && remote) {
          addArgs.push(`=remote-address=${remote}`);
        }
        await this.safeApiWrite(api, '/ppp/secret/add', addArgs);
        this.logger.log(
          `Secret PPPoE '${pppoeLogin}' criado em ${host} (profile=${profile}${remote ? `, remote-address=${remote}` : ''})`,
        );
        return;
      }

      const setArgs = [
        `=.id=${secret['.id']}`,
        `=password=${pppoePassword}`,
        `=profile=${profile}`,
        `=disabled=${enable ? 'no' : 'yes'}`,
      ];
      if (remoteProvided && !remote) {
        await this.safeApiWrite(api, '/ppp/secret/set', setArgs);
        await this.safeApiWrite(api, '/ppp/secret/unset', [
          `=numbers=${secret['.id']}`,
          '=value-name=remote-address',
        ]);
        this.logger.log(
          `Secret PPPoE '${pppoeLogin}' atualizado em ${host} (profile=${profile}, remote-address removido)`,
        );
        return;
      }
      if (remoteProvided && remote) {
        setArgs.push(`=remote-address=${remote}`);
      }
      await this.safeApiWrite(api, '/ppp/secret/set', setArgs);
      this.logger.log(
        `Secret PPPoE '${pppoeLogin}' atualizado em ${host} (profile=${profile}${
          remoteProvided ? `, remote-address=${remote || '(limpo)'}` : ''
        })`,
      );
    } catch (error: any) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(this.formatMikrotikError(error));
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
    vpnOptions?: MikrotikVpnOptions,
    remoteAddress?: string,
  ) {
    await this.syncPppoeSecret(
      host,
      port,
      username,
      password,
      pppoeLogin,
      pppoePassword,
      profileName,
      rateLimit,
      false,
      vpnOptions,
      remoteAddress,
    );
  }

  async enablePppoeSecret(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    vpnOptions?: MikrotikVpnOptions,
  ) {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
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
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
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
    await this.terminateSession(host, port, username, password, oldLogin, vpnOptions);
    if (newLogin.trim().toLowerCase() !== oldLogin.trim().toLowerCase()) {
      await this.terminateSession(host, port, username, password, newLogin, vpnOptions);
    }
  }

  /** Suspende: apenas troca profile para `suspenso` (sem desabilitar secret nem derrubar sessao). */
  async suspendPppoeSecret(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    _blockingProfile?: string,
    vpnOptions?: MikrotikVpnOptions,
  ) {
    await this.changePppoeProfile(
      host,
      port,
      username,
      password,
      pppoeLogin,
      MIKROTIK_SUSPENDED_PROFILE,
      undefined,
      vpnOptions,
    );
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
    vpnOptions?: MikrotikVpnOptions,
  ) {
    const profile = originalProfile?.trim() || 'default';
    await this.changePppoeProfile(
      host,
      port,
      username,
      password,
      pppoeLogin,
      profile,
      rateLimit,
      vpnOptions,
    );
    await this.terminateSession(host, port, username, password, pppoeLogin, vpnOptions);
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
    vpnOptions?: MikrotikVpnOptions,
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
      api = await this.connect(host, port, username, password, vpnOptions);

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
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<void> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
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

export function mikrotikVpnOptionsFromNas(nas: {
  connection_type?: string;
  vpn_tunnel_ip?: string | null;
}): MikrotikVpnOptions {
  return {
    connection_type: nas.connection_type || 'direct',
    vpn_tunnel_ip: nas.vpn_tunnel_ip,
  };
}
