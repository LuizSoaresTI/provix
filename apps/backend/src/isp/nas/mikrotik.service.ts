import './mikrotik-routeros-patch';
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { RouterOSAPI } from 'node-routeros';

export const MIKROTIK_SUSPENDED_PROFILE = 'suspenso';
export const MIKROTIK_BLOCKING_POOL = 'bloqueio';

/** IP de bloqueio Mikrotik: 10.24.0.0/22. */
export function isMikrotikBlockingIp(ip?: string | null): boolean {
  const value = String(ip || '').trim();
  const m = value.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const octet3 = Number(m[3]);
  return Number(m[1]) === 10 && Number(m[2]) === 24 && octet3 >= 0 && octet3 <= 3;
}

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
  ipv6Prefix?: string | null;
  ipv6Pd?: string | null;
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

export type MikrotikIpv6Info = {
  ipv6Address: string | null;
  ipv6Prefix: string | null;
  ipv6Pd: string | null;
};

export type MikrotikActiveSessionResult =
  | { online: false; confirmed: boolean }
  | MikrotikActiveSessionOnline;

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
    timeoutSeconds = 15,
  ): Promise<RouterOSAPI> {
    const resolvedHost = this.resolveConnectionHost(host, vpnOptions);
    if (!resolvedHost) {
      throw new BadRequestException('Mikrotik VPN: IP do tunel nao configurado');
    }
    const api = new RouterOSAPI({
      host: resolvedHost,
      port,
      user: username,
      password,
      timeout: timeoutSeconds,
    });
    try {
      await api.connect();
      return api;
    } catch (error: any) {
      throw new BadRequestException(
        `Nao foi possivel conectar ao Mikrotik: ${this.formatConnectError(error, resolvedHost, port)}`,
      );
    }
  }

  private formatConnectError(error: any, host: string, port: number): string {
    const errno = error?.errno;
    const code = String(error?.code || error?.errno || '').toUpperCase();
    const message = String(error?.message || '').trim();

    // node-routeros usa errno numerico (-111) ou string (ECONNREFUSED / CANTLOGIN)
    if (errno === -111 || code === 'ECONNREFUSED' || code === '-111') {
      return (
        `conexao recusada em ${host}:${port}. ` +
        `O tunel VPN pode estar ativo, mas a API do Mikrotik nao esta aceitando conexoes nesse IP/porta. ` +
        `No Mikrotik: /ip service print (api=enabled, address inclui 10.50.0.0/16) e firewall input no wg-provix.`
      );
    }
    if (errno === -110 || code === 'ETIMEDOUT' || code === '-110' || message.toLowerCase().includes('timed out')) {
      return (
        `timeout em ${host}:${port}. ` +
        `Verifique VPN (handshake), rota 10.50.0.0/16 e se a porta da API esta liberada no firewall.`
      );
    }
    if (code === 'CANTLOGIN' || message.toLowerCase().includes('password') || message.toLowerCase().includes('invalid')) {
      return message || 'usuario ou senha da API invalidos';
    }
    return message || `erro de conexao em ${host}:${port}`;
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

  /** RouterOS 7 trata nome de pool como case-sensitive (BLOQUEIO != bloqueio). */
  private actualPoolName(pool: MikrotikRow | null): string {
    const name = String(pool?.name || '').trim();
    return name || MIKROTIK_BLOCKING_POOL;
  }

  async ensureBlockingPool(
    host: string,
    port: number,
    username: string,
    password: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<string> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      const pool = await this.findByName(api, '/ip/pool/print', MIKROTIK_BLOCKING_POOL);
      if (pool) return this.actualPoolName(pool);

      await api.write('/ip/pool/add', [
        `=name=${MIKROTIK_BLOCKING_POOL}`,
        '=ranges=10.24.0.2-10.24.3.254',
        '=comment=Pool de bloqueio - gerado pelo Provix',
      ]);
      this.logger.log(`IP Pool '${MIKROTIK_BLOCKING_POOL}' criado em ${host}`);
      return MIKROTIK_BLOCKING_POOL;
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
      let pool = await this.findByName(api, '/ip/pool/print', MIKROTIK_BLOCKING_POOL);
      if (!pool) {
        await api.write('/ip/pool/add', [
          `=name=${MIKROTIK_BLOCKING_POOL}`,
          '=ranges=10.24.0.2-10.24.3.254',
          '=comment=Pool de bloqueio - gerado pelo Provix',
        ]);
        pool = await this.findByName(api, '/ip/pool/print', MIKROTIK_BLOCKING_POOL);
      }
      const poolName = this.actualPoolName(pool);

      const profile = await this.findByName(api, '/ppp/profile/print', MIKROTIK_SUSPENDED_PROFILE);
      if (profile) {
        const remote = String(profile['remote-address'] || '').trim();
        if (remote !== poolName) {
          await this.safeApiWrite(api, '/ppp/profile/set', [
            `=.id=${profile['.id']}`,
            `=remote-address=${poolName}`,
            '=local-address=10.24.0.1',
          ]);
          this.logger.warn(
            `Perfil '${MIKROTIK_SUSPENDED_PROFILE}' em ${host} tinha remote-address='${remote || 'vazio'}' — corrigido para ${poolName}`,
          );
        }
        return;
      }

      await api.write('/ppp/profile/add', [
        `=name=${MIKROTIK_SUSPENDED_PROFILE}`,
        '=local-address=10.24.0.1',
        `=remote-address=${poolName}`,
        '=rate-limit=512k/512k',
        '=comment=Perfil de suspensao - gerado pelo Provix',
      ]);
      this.logger.log(`Perfil '${MIKROTIK_SUSPENDED_PROFILE}' criado em ${host} (remote-address=${poolName})`);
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
      ipv6Prefix: null,
      ipv6Pd: null,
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
    const login = pppoeLogin.trim();
    if (!login) return '';
    const queries = [login];
    if (login.toLowerCase() !== login) queries.push(login.toLowerCase());
    for (const user of queries) {
      const bindings = await this.tryWriteAll(api, '/interface/pppoe-server/print', [`?user=${user}`]);
      for (const binding of bindings) {
        const serviceName = String(binding.service || binding['service-name'] || '').trim();
        if (serviceName) return formatPppoeServerInterfaceLabel(serviceName);
      }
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
      const secret = await this.findPppoeSecret(api, pppoeLogin);
      const fromSecret = String(secret?.profile || '').trim();
      return fromSecret || undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Resolve IPv6 da sessao PPPoE no Mikrotik:
   * - ipv6Address: endereco global (se houver) em /ipv6/address
   * - ipv6Prefix: prefixo framed/WAN em /ipv6/route (ex: 2804:...:633::/64)
   * - ipv6Pd: Prefix Delegation em /ipv6/dhcp-server/binding (ia-type=pd)
   */
  private async resolveIpv6Info(
    api: RouterOSAPI,
    interfaceName: string,
    session: MikrotikRow,
    caches?: {
      addresses?: MikrotikRow[];
      bindings?: MikrotikRow[];
      routes?: MikrotikRow[];
    },
  ): Promise<MikrotikIpv6Info> {
    const result: MikrotikIpv6Info = {
      ipv6Address: null,
      ipv6Prefix: null,
      ipv6Pd: null,
    };

    const fromActive = String(session['ipv6-address'] || session['ipv6-addresses'] || '').trim();
    if (fromActive) {
      result.ipv6Address = fromActive.split(',')[0].trim();
    }

    if (!interfaceName) return result;

    const loaded = await this.loadIpv6Rows(api, interfaceName, caches);
    try {
      for (const row of loaded.addresses) {
        if (row.disabled === 'true') continue;
        const addr = String(row.address || '').trim();
        if (addr && !addr.toLowerCase().startsWith('fe80:')) {
          result.ipv6Address = result.ipv6Address || addr;
        }
      }
    } catch {
      /* IPv6 pode nao estar habilitado no NAS */
    }

    try {
      for (const binding of loaded.bindings) {
        if (binding.disabled === 'true') continue;
        const server = String(binding['active-server'] || binding.server || '').trim();
        if (server !== interfaceName) continue;
        const address = String(binding.address || '').trim();
        if (!address) continue;
        const iaType = String(binding['ia-type'] || '').toLowerCase();
        if (iaType === 'pd') {
          result.ipv6Pd = address;
        } else if (iaType === 'na' || iaType === 'ta') {
          result.ipv6Address = result.ipv6Address || address;
        }
      }
    } catch {
      /* DHCPv6 PD pode nao existir no NAS */
    }

    try {
      for (const route of loaded.routes) {
        if (route.active === 'false' || route.inactive === 'true') continue;
        const dst = String(route['dst-address'] || '').trim();
        if (!dst || dst.toLowerCase().startsWith('fe80:')) continue;

        const gateway = String(route.gateway || '').trim();
        const vrf = String(route['vrf-interface'] || '').trim();
        const matchesIface =
          gateway === interfaceName ||
          vrf === interfaceName ||
          gateway.endsWith(`%${interfaceName}`);
        if (!matchesIface) continue;

        if (route.dhcp === 'true') {
          if (!result.ipv6Pd) result.ipv6Pd = dst;
          continue;
        }
        if (route.connect === 'true') continue;
        if (!result.ipv6Prefix) result.ipv6Prefix = dst;
      }
    } catch {
      /* rotas IPv6 opcionais */
    }

    return result;
  }

  /**
   * RouterOS 7 nao devolve perfil, interface nem bytes em /ppp/active.
   * As tres leituras de IPv6 nao dependem uma da outra.
   */
  private async loadIpv6Rows(
    api: RouterOSAPI,
    interfaceName: string,
    caches?: {
      addresses?: MikrotikRow[];
      bindings?: MikrotikRow[];
      routes?: MikrotikRow[];
    },
  ): Promise<{ addresses: MikrotikRow[]; bindings: MikrotikRow[]; routes: MikrotikRow[] }> {
    if (caches?.addresses || caches?.bindings || caches?.routes) {
      return {
        addresses: (caches.addresses || []).filter(
          (row) => String(row.interface || row['actual-interface'] || '').trim() === interfaceName,
        ),
        bindings: caches.bindings || [],
        routes: caches.routes || [],
      };
    }

    const [addresses, bindingFirst, routeFirst] = await Promise.all([
      this.tryWriteAll(api, '/ipv6/address/print', [`?interface=${interfaceName}`]),
      this.tryWriteAll(api, '/ipv6/dhcp-server/binding/print', [`?active-server=${interfaceName}`]),
      this.tryWriteAll(api, '/ipv6/route/print', [`?gateway=${interfaceName}`]),
    ]);

    let bindings = bindingFirst;
    if (!bindings.length) {
      bindings = await this.tryWriteAll(api, '/ipv6/dhcp-server/binding/print', [
        `?server=${interfaceName}`,
      ]);
    }

    let routes = routeFirst;
    const hasGlobal = routes.some((route) => {
      const dst = String(route['dst-address'] || '').trim().toLowerCase();
      return !!dst && !dst.startsWith('fe80:');
    });
    if (!hasGlobal) {
      routes = await this.tryWriteAll(api, '/ipv6/route/print', [
        `?vrf-interface=${interfaceName}`,
      ]);
    }

    return { addresses, bindings, routes };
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
      // Ponto de vista do roteador: rx = upload do cliente, tx = download do cliente
      const rx = this.parseMikrotikNumber(row['rx-bits-per-second']);
      const tx = this.parseMikrotikNumber(row['tx-bits-per-second']);
      return { downloadBps: tx, uploadBps: rx };
    } catch {
      return { downloadBps: 0, uploadBps: 0 };
    }
  }

  /**
   * Bytes acumulados da interface dinamica PPPoE.
   * Fallback quando /ppp/active nao traz bytes-in/bytes-out.
   * Roteador: rx-byte = upload cliente, tx-byte = download cliente.
   */
  private async readInterfaceTrafficBytes(
    api: RouterOSAPI,
    interfaceName: string,
  ): Promise<{ downloadBytes: number; uploadBytes: number }> {
    if (!interfaceName) return { downloadBytes: 0, uploadBytes: 0 };
    try {
      const rows = await this.tryWriteAll(api, '/interface/print', [
        `?name=${interfaceName}`,
        '=.proplist=name,rx-byte,tx-byte',
      ]);
      const row = rows[0];
      if (!row) return { downloadBytes: 0, uploadBytes: 0 };
      return {
        downloadBytes: this.parseMikrotikNumber(row['tx-byte']),
        uploadBytes: this.parseMikrotikNumber(row['rx-byte']),
      };
    } catch {
      return { downloadBytes: 0, uploadBytes: 0 };
    }
  }

  private async enrichPppActiveSession(
    api: RouterOSAPI,
    session: MikrotikRow,
    pppoeLogin: string,
  ): Promise<MikrotikActiveSessionOnline> {
    const result = this.buildBasicActiveSession(session);
    const iface = result.interfaceName || '';
    const emptyIpv6: MikrotikIpv6Info = { ipv6Address: null, ipv6Prefix: null, ipv6Pd: null };

    const [serverInterface, profile, ipv6, rates, bytes] = await Promise.all([
      this.resolvePppoeServerInterface(api, pppoeLogin).catch(() => ''),
      this.resolveSessionProfile(api, pppoeLogin, session).catch(() => undefined),
      this.resolveIpv6Info(api, iface, session).catch(() => emptyIpv6),
      iface
        ? this.readInterfaceTrafficBps(api, iface)
        : Promise.resolve({ downloadBps: 0, uploadBps: 0 }),
      iface
        ? this.readInterfaceTrafficBytes(api, iface)
        : Promise.resolve({ downloadBytes: 0, uploadBytes: 0 }),
    ]);

    if (serverInterface) result.serverInterface = serverInterface;
    if (profile) result.profile = profile;
    result.ipv6Address = ipv6.ipv6Address;
    result.ipv6Prefix = ipv6.ipv6Prefix;
    result.ipv6Pd = ipv6.ipv6Pd;
    result.downloadBps = rates.downloadBps;
    result.uploadBps = rates.uploadBps;

    const currentDownload = this.parseMikrotikNumber(result.download as string | number | undefined);
    const currentUpload = this.parseMikrotikNumber(result.upload as string | number | undefined);
    if (currentDownload <= 0 && bytes.downloadBytes > 0) {
      result.download = bytes.downloadBytes;
    }
    if (currentUpload <= 0 && bytes.uploadBytes > 0) {
      result.upload = bytes.uploadBytes;
    }

    return result;
  }

  private async findActivePppSession(
    api: RouterOSAPI,
    pppoeLogin: string,
    scanAll = false,
    strict = false,
  ): Promise<MikrotikRow | null> {
    const login = pppoeLogin.trim();
    if (!login) return null;
    const read = (path: string, args?: string[]) =>
      strict ? this.writeAll(api, path, args) : this.tryWriteAll(api, path, args);
    const queries = [login];
    if (login.toLowerCase() !== login) queries.push(login.toLowerCase());
    for (const name of queries) {
      const rows = await read('/ppp/active/print', [`?name=${name}`]);
      if (rows.length > 0) return rows[0];
    }
    if (!scanAll) return null;
    const all = await read('/ppp/active/print');
    const target = login.toLowerCase();
    return (
      all.find((row) => String(row.name || '').trim().toLowerCase() === target) || null
    );
  }

  async getActiveSession(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<MikrotikActiveSessionResult> {
    const started = Date.now();
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      const session = await this.findActivePppSession(api, pppoeLogin, false, true);
      if (!session) return { online: false, confirmed: true };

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
      return { online: false, confirmed: false };
    } finally {
      const ms = Date.now() - started;
      if (ms >= 3000) {
        this.logger.warn(`getActiveSession lento para ${pppoeLogin}: ${ms}ms`);
      }
      await this.closeApi(api);
    }
  }

  /**
   * Lista sessoes PPPoE ativas no NAS.
   * presenceOnly: so /ppp/active/print (online/offline). Sem secret, IPv6 nem interface extra.
   */
  async listActivePppoeSessions(
    host: string,
    port: number,
    username: string,
    password: string,
    vpnOptions?: MikrotikVpnOptions,
    options?: { presenceOnly?: boolean },
  ): Promise<{
    sessions: Array<{
      pppoeLogin: string;
      address?: string;
      ipv6Address?: string | null;
      ipv6Prefix?: string | null;
      ipv6Pd?: string | null;
      macAddress?: string;
      download?: string;
      upload?: string;
      profile?: string;
      service?: string;
      interfaceName?: string;
      serverInterface?: string;
    }>;
    activeCount: number | null;
  }> {
    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions, 45);
      const sessions = await this.writeAll(api, '/ppp/active/print');
      let activeCount: number | null = null;
      try {
        const counted = await this.writeAll(api, '/ppp/active/print', ['=count-only=']);
        const raw = counted?.[0]?.ret ?? counted?.[0]?.count;
        const parsed = Number(raw);
        if (Number.isInteger(parsed) && parsed >= 0) activeCount = parsed;
      } catch (error: any) {
        this.logger.warn(
          `Contagem /ppp/active falhou em ${host}: ${error?.message || error}`,
        );
      }
      if (options?.presenceOnly) {
        const presence = [];
        for (const session of sessions) {
          const pppoeLogin = String(session.name || '').trim();
          if (!pppoeLogin) continue;
          const interfaceName = String(session.interface || session['interface-name'] || '').trim();
          const profile = String(session.profile || '').trim();
          presence.push({
            pppoeLogin,
            address: session.address,
            ipv6Address: null,
            ipv6Prefix: null,
            ipv6Pd: null,
            macAddress: session['caller-id'],
            download: session['bytes-in'],
            upload: session['bytes-out'],
            profile: profile || undefined,
            service: session.service,
            interfaceName: interfaceName || undefined,
          });
        }
        return { sessions: presence, activeCount };
      }
      const pppoeServerBindings = await this.writeAll(api, '/interface/pppoe-server/print');
      const secrets = await this.writeAll(api, '/ppp/secret/print');
      const ipv6Addresses = await this.tryWriteAll(api, '/ipv6/address/print');
      const ipv6Bindings = await this.tryWriteAll(api, '/ipv6/dhcp-server/binding/print');
      const ipv6Routes = await this.tryWriteAll(api, '/ipv6/route/print');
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

      const mapped = [];
      for (const session of sessions) {
        const pppoeLogin = String(session.name || '').trim();
        if (!pppoeLogin) continue;
        const loginKey = pppoeLogin.toLowerCase();
        const clientInterface = this.resolvePppoeClientInterface(session);
        const ipv6 = await this.resolveIpv6Info(api, clientInterface, session, {
          addresses: ipv6Addresses,
          bindings: ipv6Bindings,
          routes: ipv6Routes,
        });
        mapped.push({
          pppoeLogin,
          address: session.address,
          ipv6Address: ipv6.ipv6Address,
          ipv6Prefix: ipv6.ipv6Prefix,
          ipv6Pd: ipv6.ipv6Pd,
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
        });
      }
      return { sessions: mapped, activeCount };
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
      const session = await this.findActivePppSession(api, pppoeLogin);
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
      await this.applySecretProfile(api, secret, profile);
      const applied = await this.readSecretProfile(api, pppoeLogin);
      if (applied !== profile) {
        throw new BadRequestException(
          `Falha ao aplicar profile '${profile}' no secret '${pppoeLogin}' (atual: ${applied || 'vazio'})`,
        );
      }
      this.logger.log(`Profile do secret '${pppoeLogin}' alterado para '${profile}' no ${host}`);
    } finally {
      await this.closeApi(api);
    }
  }

  private async applySecretProfile(
    api: RouterOSAPI,
    secret: MikrotikRow,
    profile: string,
  ): Promise<void> {
    await this.safeApiWrite(api, '/ppp/secret/set', [
      `=.id=${secret['.id']}`,
      `=profile=${profile}`,
    ]);
    const current = String(secret.name || '').trim();
    const afterSet = current ? await this.readSecretProfile(api, current) : '';
    if (afterSet === profile) return;
    await this.safeApiWrite(api, '/ppp/secret/set', [
      `=numbers=${secret['.id']}`,
      `=profile=${profile}`,
    ]);
  }

  private async readSecretProfile(api: RouterOSAPI, pppoeLogin: string): Promise<string> {
    const secret = await this.findPppoeSecret(api, pppoeLogin);
    return String(secret?.profile || '').trim();
  }

  /**
   * Garante profile `suspenso` nos secrets existentes e derruba sessao ativa
   * se o IP nao for de bloqueio. Nao cria secret.
   */
  async enforceSuspendedSecrets(
    host: string,
    port: number,
    username: string,
    password: string,
    logins: string[],
    vpnOptions?: MikrotikVpnOptions,
    confirmStillSuspended?: (login: string) => Promise<boolean>,
  ): Promise<Array<{ login: string; changed: boolean; dropped: boolean }>> {
    const unique = [...new Set(logins.map((login) => String(login || '').trim()).filter(Boolean))];
    if (unique.length === 0) return [];

    await this.ensureSuspensionSetup(host, port, username, password, vpnOptions);

    let api: RouterOSAPI | undefined;
    const results: Array<{ login: string; changed: boolean; dropped: boolean }> = [];
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      const stillSuspended = async (login: string): Promise<boolean> => {
        if (!confirmStillSuspended) return true;
        return confirmStillSuspended(login);
      };
      for (const login of unique) {
        const secret = await this.findPppoeSecret(api, login);
        if (!secret) {
          this.logger.error(`Secret '${login}' nao encontrado no ${host} — profile nao alterado`);
          results.push({ login, changed: false, dropped: false });
          continue;
        }
        const current = String(secret.profile || '').trim();
        const session = await this.findActivePppSession(api, login);
        const sessionIp = String(session?.address || '').trim();
        const needsProfileChange = current !== MIKROTIK_SUSPENDED_PROFILE;
        const needsDrop = !!session && (needsProfileChange || !isMikrotikBlockingIp(sessionIp));
        if (!needsProfileChange && !needsDrop) {
          results.push({ login, changed: false, dropped: false });
          continue;
        }
        let changed = false;
        try {
          let suspendedNow = false;
          try {
            suspendedNow = await stillSuspended(login);
          } catch (err: any) {
            this.logger.error(
              `Secret '${login}' no ${host} nao rebloqueado — falha ao reler o contrato: ${err?.message || err}`,
            );
            results.push({ login, changed: false, dropped: false });
            continue;
          }
          if (!suspendedNow) {
            this.logger.log(
              `Secret '${login}' no ${host} nao rebloqueado — contrato nao esta mais suspenso`,
            );
            results.push({ login, changed: false, dropped: false });
            continue;
          }
          if (needsProfileChange) {
            await this.applySecretProfile(api, secret, MIKROTIK_SUSPENDED_PROFILE);
            const applied = await this.readSecretProfile(api, login);
            if (applied !== MIKROTIK_SUSPENDED_PROFILE) {
              throw new BadRequestException(
                `Falha ao reaplicar profile suspenso no secret '${login}' (atual: ${applied || current || 'vazio'})`,
              );
            }
            changed = true;
            this.logger.warn(
              `Secret '${login}' no ${host} estava com profile '${current}' — reaplicado '${MIKROTIK_SUSPENDED_PROFILE}'`,
            );
          }
          let dropped = false;
          if (needsDrop && session) {
            try {
              suspendedNow = await stillSuspended(login);
            } catch (err: any) {
              this.logger.error(
                `Sessao de '${login}' no ${host} nao derrubada — falha ao reler o contrato: ${err?.message || err}`,
              );
              suspendedNow = false;
            }
            if (!suspendedNow) {
              if (changed) {
                try {
                  await this.applySecretProfile(api, secret, current || 'default');
                  this.logger.warn(
                    `Secret '${login}' no ${host} revertido para '${current || 'default'}' — contrato nao esta mais suspenso`,
                  );
                } catch (revertErr: any) {
                  this.logger.error(
                    `Falha ao reverter profile de '${login}' no ${host}: ${revertErr?.message || revertErr}`,
                  );
                }
              }
              results.push({ login, changed: false, dropped: false });
              continue;
            }
            await this.safeApiWrite(api, '/ppp/active/remove', [`=.id=${session['.id']}`]);
            dropped = true;
            this.logger.warn(
              `Sessao de '${login}' derrubada em ${host} para aplicar IP de bloqueio (ip atual: ${sessionIp || 'vazio'})`,
            );
          }
          results.push({ login, changed, dropped });
        } catch (err: any) {
          this.logger.error(
            `Falha ao reaplicar suspensao de '${login}' no ${host}: ${err?.message || err}`,
          );
          results.push({ login, changed: false, dropped: false });
        }
      }
    } finally {
      await this.closeApi(api);
    }
    return results;
  }

  /**
   * Contrato ativo que ficou com profile `suspenso` (corrida do scheduler com a baixa)
   * volta ao profile do plano. Derruba sessao no IP de bloqueio para reconectar.
   * Nao cria secret.
   */
  async restoreReleasedSecrets(
    host: string,
    port: number,
    username: string,
    password: string,
    targets: Array<{ login: string; profile: string; rateLimit?: string }>,
    vpnOptions?: MikrotikVpnOptions,
    confirmStillActive?: (login: string) => Promise<boolean>,
  ): Promise<Array<{ login: string; restored: boolean; dropped: boolean }>> {
    const unique = new Map<string, { login: string; profile: string; rateLimit?: string }>();
    for (const target of targets) {
      const login = String(target?.login || '').trim();
      if (!login) continue;
      unique.set(login.toLowerCase(), {
        login,
        profile: String(target.profile || '').trim() || 'default',
        rateLimit: target.rateLimit,
      });
    }
    const list = [...unique.values()];
    if (list.length === 0) return [];

    const ensured = new Set<string>();
    for (const target of list) {
      if (target.profile === 'default' || ensured.has(target.profile)) continue;
      await this.ensurePlanProfile(
        host,
        port,
        username,
        password,
        target.profile,
        target.rateLimit,
        vpnOptions,
      );
      ensured.add(target.profile);
    }

    const stillActive = async (login: string): Promise<boolean> => {
      if (!confirmStillActive) return true;
      return confirmStillActive(login);
    };

    let api: RouterOSAPI | undefined;
    const results: Array<{ login: string; restored: boolean; dropped: boolean }> = [];
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      for (const target of list) {
        const secret = await this.findPppoeSecret(api, target.login);
        if (!secret) {
          this.logger.error(`Secret '${target.login}' nao encontrado no ${host} — liberacao nao aplicada`);
          results.push({ login: target.login, restored: false, dropped: false });
          continue;
        }
        const current = String(secret.profile || '').trim();
        const session = await this.findActivePppSession(api, target.login);
        const sessionIp = String(session?.address || '').trim();
        const needsRestore = current === MIKROTIK_SUSPENDED_PROFILE;
        const needsDrop =
          !!session && (needsRestore || !sessionIp || isMikrotikBlockingIp(sessionIp));
        if (!needsRestore && !needsDrop) {
          results.push({ login: target.login, restored: false, dropped: false });
          continue;
        }
        let restored = false;
        try {
          let activeNow = false;
          try {
            activeNow = await stillActive(target.login);
          } catch (err: any) {
            this.logger.error(
              `Secret '${target.login}' no ${host} nao liberado — falha ao reler o contrato: ${err?.message || err}`,
            );
            results.push({ login: target.login, restored: false, dropped: false });
            continue;
          }
          if (!activeNow) {
            this.logger.log(
              `Secret '${target.login}' no ${host} nao liberado — contrato nao esta ativo`,
            );
            results.push({ login: target.login, restored: false, dropped: false });
            continue;
          }
          if (needsRestore || needsDrop) {
            await this.safeApiWrite(api, '/ppp/secret/set', [
              `=.id=${secret['.id']}`,
              '=disabled=no',
            ]);
          }
          if (needsRestore) {
            await this.applySecretProfile(api, secret, target.profile);
            const applied = await this.readSecretProfile(api, target.login);
            if (applied !== target.profile) {
              throw new BadRequestException(
                `Falha ao restaurar profile '${target.profile}' no secret '${target.login}' (atual: ${applied || current || 'vazio'})`,
              );
            }
            restored = true;
          }
          let dropped = false;
          if (needsDrop && session) {
            try {
              activeNow = await stillActive(target.login);
            } catch (err: any) {
              this.logger.error(
                `Sessao de '${target.login}' no ${host} nao derrubada — falha ao reler o contrato: ${err?.message || err}`,
              );
              activeNow = false;
            }
            if (!activeNow) {
              if (restored) {
                try {
                  await this.applySecretProfile(api, secret, MIKROTIK_SUSPENDED_PROFILE);
                  this.logger.warn(
                    `Secret '${target.login}' no ${host} voltou para '${MIKROTIK_SUSPENDED_PROFILE}' — contrato nao esta mais ativo`,
                  );
                } catch (revertErr: any) {
                  this.logger.error(
                    `Falha ao reverter profile de '${target.login}' no ${host}: ${revertErr?.message || revertErr}`,
                  );
                }
              }
              results.push({ login: target.login, restored: false, dropped: false });
              continue;
            }
            await this.safeApiWrite(api, '/ppp/active/remove', [`=.id=${session['.id']}`]);
            dropped = true;
          }
          if (restored || dropped) {
            this.logger.warn(
              `Secret '${target.login}' no ${host} liberado (profile '${current}' -> '${restored ? target.profile : current}', sessao derrubada=${dropped})`,
            );
          }
          results.push({ login: target.login, restored, dropped });
        } catch (err: any) {
          this.logger.error(
            `Falha ao liberar '${target.login}' no ${host}: ${err?.message || err}`,
          );
          results.push({ login: target.login, restored: false, dropped: false });
        }
      }
    } finally {
      await this.closeApi(api);
    }
    return results;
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
        if (String(secret['remote-address'] || '').trim()) {
          await this.safeApiWrite(api, '/ppp/secret/unset', [
            `=numbers=${secret['.id']}`,
            '=value-name=remote-address',
          ]);
        }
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

  /**
   * Cancelamento: remove o secret PPPoE e derruba sessao ativa.
   * Sem secret o cliente nao reconecta; na reativacao o activateFromInactive recria o secret.
   */
  async removePppoeSecret(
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
      const secret = await this.findPppoeSecret(api, pppoeLogin);
      if (secret) {
        await api.write('/ppp/secret/remove', [`=.id=${secret['.id']}`]);
        this.logger.log(`Secret PPPoE '${pppoeLogin}' removido em ${host}`);
      } else {
        this.logger.log(`Secret PPPoE '${pppoeLogin}' nao encontrado em ${host} — nada a remover`);
      }
    } catch (error: any) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(this.formatMikrotikError(error));
    } finally {
      await this.closeApi(api);
    }
    await this.terminateSession(host, port, username, password, pppoeLogin, vpnOptions);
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

  /**
   * Reativa: restaura profile do plano, reabilita o secret e derruba a sessao
   * que ainda estava autenticada com o profile anterior.
   * Se o cliente voltar em 10.24, tenta de novo.
   * cleared=false deixa a sessao aberta no banco para o ciclo de 1 minuto.
   */
  async reactivatePppoeSecret(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    originalProfile: string,
    rateLimit?: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<{ cleared: boolean }> {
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
    await this.enablePppoeSecret(host, port, username, password, pppoeLogin, vpnOptions);
    return this.dropBlockingSession(host, port, username, password, pppoeLogin, vpnOptions);
  }

  /**
   * Derruba a sessao que ainda vale o profile anterior.
   * A primeira passagem remove qualquer IP. As seguintes so removem se o
   * cliente voltou no bloqueio (10.24) ou sem endereco. Ate 3 vezes, 2s entre elas.
   * Falha de conexao devolve cleared=false para o ciclo seguinte.
   */
  async dropBlockingSession(
    host: string,
    port: number,
    username: string,
    password: string,
    pppoeLogin: string,
    vpnOptions?: MikrotikVpnOptions,
  ): Promise<{ cleared: boolean }> {
    const attempts = 3;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      let api: RouterOSAPI | undefined;
      try {
        api = await this.connect(host, port, username, password, vpnOptions);
        const session = await this.findActivePppSession(api, pppoeLogin, true);
        if (!session) return { cleared: true };
        const address = String(session.address || '').trim();
        const stillBlocked = !address || isMikrotikBlockingIp(address);
        if (attempt > 1 && !stillBlocked) return { cleared: true };
        await this.safeApiWrite(api, '/ppp/active/remove', [`=.id=${session['.id']}`]);
        this.logger.log(
          `Sessao de '${pppoeLogin}' derrubada em ${host} (tentativa ${attempt}, ip ${address || 'vazio'})`,
        );
      } catch (error: any) {
        this.logger.warn(
          `Aviso ao derrubar sessao de bloqueio de '${pppoeLogin}': ${error?.message || error}`,
        );
        return { cleared: false };
      } finally {
        await this.closeApi(api);
      }
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    let api: RouterOSAPI | undefined;
    try {
      api = await this.connect(host, port, username, password, vpnOptions);
      const session = await this.findActivePppSession(api, pppoeLogin, true);
      if (!session) return { cleared: true };
      const address = String(session.address || '').trim();
      const cleared = !!address && !isMikrotikBlockingIp(address);
      if (!cleared) {
        this.logger.warn(
          `Sessao de '${pppoeLogin}' segue no IP de bloqueio ${address} em ${host}`,
        );
      }
      return { cleared };
    } catch (error: any) {
      this.logger.warn(
        `Aviso ao confirmar sessao de '${pppoeLogin}': ${error?.message || error}`,
      );
      return { cleared: false };
    } finally {
      await this.closeApi(api);
    }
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
