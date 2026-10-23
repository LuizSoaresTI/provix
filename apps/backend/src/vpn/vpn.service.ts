import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { promisify } from 'util';
import * as crypto from 'crypto';
import { VpnPeer, RouterOsVersion } from './vpn-peer.entity';
import { encrypt, decrypt } from '../common/utils/crypto.util';

const execFileAsync = promisify(execFile);

const HUB_PUBLIC_KEY = 'QfgA4fBYzq9/0G8Y7m+PPle7O7jOQwDpj8nfThezzTM=';
const HUB_ENDPOINT = '2.25.197.150';
const HUB_PORT = 51955;
const TUNNEL_NETWORK = '10.50.0.0/16';
const MIKROTIK_LISTEN_PORT = 13231;
const HANDSHAKE_CONNECTED_SECONDS = 180;
const WG_PEER_SCRIPT = '/usr/local/bin/provix-wg-peer.sh';
const OVPN_PEER_SCRIPT = '/usr/local/bin/provix-ovpn-peer.sh';
const OVPN_PORT = 1194;

export interface GerarPeerResult {
  id: number;
  downloadUrl: string;
  routerosVersion: RouterOsVersion;
}

export interface VpnPeerStatusResult {
  status: 'connected' | 'disconnected' | 'none';
  last_handshake_at: Date | null;
  peer_status: string | null;
  tunnel_ip: string | null;
  token_available: boolean;
  token_expires_at: Date | null;
  routeros_version: RouterOsVersion | null;
}

@Injectable()
export class VpnService {
  private readonly logger = new Logger(VpnService.name);

  constructor(
    @InjectRepository(VpnPeer)
    private readonly vpnPeerRepository: Repository<VpnPeer>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  assertProviderAccess(
    user: { role?: string; providerSlug?: string },
    providerSlug: string,
  ): void {
    if (user?.role === 'super_admin') return;
    if (user?.providerSlug !== providerSlug) {
      throw new ForbiddenException('Acesso negado a este provedor');
    }
  }

  private apiBaseUrl(): string {
    return (process.env.API_BASE_URL || 'https://app.provixisp.com.br/api').replace(
      /\/$/,
      '',
    );
  }

  /**
   * Par WireGuard (Curve25519) sem o binario wg. O pod de producao nao tem
   * wireguard-tools; o formato (32 bytes, base64) e o mesmo de `wg genkey`.
   */
  private generateWireGuardKeyPair(): {
    privateKey: string;
    publicKey: string;
  } {
    try {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
      const privDer = privateKey.export({ type: 'pkcs8', format: 'der' });
      const pubDer = publicKey.export({ type: 'spki', format: 'der' });
      const privRaw = privDer.subarray(privDer.length - 32);
      const pubRaw = pubDer.subarray(pubDer.length - 32);
      if (privRaw.length !== 32 || pubRaw.length !== 32) {
        throw new Error('chave X25519 com tamanho inesperado');
      }
      return {
        privateKey: privRaw.toString('base64'),
        publicKey: pubRaw.toString('base64'),
      };
    } catch (err) {
      this.logger.error(`Falha ao gerar chaves WireGuard: ${(err as Error).message}`);
      throw new InternalServerErrorException('Falha ao gerar chaves WireGuard');
    }
  }

  /**
   * O hub das MikroTiks (wg-mikrotik) fica no host, nao dentro do pod.
   * Com WG_HUB_SSH_HOST o backend chama o script por SSH; sem a variavel,
   * mantem o sudo local de quando o processo rodava na mesma maquina.
   */
  private async execHostScript(script: string, args: string[]): Promise<string> {
    const key = process.env.WG_HUB_SSH_KEY?.trim() || '/app/certs/provix-hub';
    const sshHost = process.env.WG_HUB_SSH_HOST?.trim() || 'root@10.10.10.3';
    if (existsSync(key)) {
      const { stdout } = await execFileAsync(
        'ssh',
        [
          '-o', 'BatchMode=yes',
          '-o', 'StrictHostKeyChecking=accept-new',
          '-o', 'UserKnownHostsFile=/dev/null',
          '-o', 'ConnectTimeout=10',
          '-i', key,
          '-o', 'IdentitiesOnly=yes',
          sshHost,
          script,
          ...args,
        ],
        { timeout: 30000 },
      );
      return stdout;
    }
    const { stdout } = await execFileAsync('sudo', [script, ...args], {
      timeout: 30000,
    });
    return stdout;
  }

  private async execHub(args: string[]): Promise<string> {
    return this.execHostScript(WG_PEER_SCRIPT, args);
  }

  private ipToInt(ip: string): number {
    const parts = ip.split('.').map((p) => parseInt(p, 10));
    return (
      ((parts[0] << 24) >>> 0) +
      ((parts[1] << 16) >>> 0) +
      ((parts[2] << 8) >>> 0) +
      (parts[3] >>> 0)
    );
  }

  private intToIp(value: number): string {
    return [
      (value >>> 24) & 255,
      (value >>> 16) & 255,
      (value >>> 8) & 255,
      value & 255,
    ].join('.');
  }

  private async allocateTunnelIp(
    excludePeerId?: number,
    routerosVersion: RouterOsVersion = '7',
  ): Promise<string> {
    const peers = await this.vpnPeerRepository.find({
      select: ['id', 'tunnel_ip'],
    });
    const used = new Set(
      peers
        .filter((p) => p.id !== excludePeerId)
        .map((p) => p.tunnel_ip),
    );

    const networkBase = routerosVersion === '6' ? '10.51.0.0' : '10.50.0.0';
    const hubIpStr = routerosVersion === '6' ? '10.51.0.1' : '10.50.0.1';
    const base = this.ipToInt(networkBase);
    const max = base + 0xffff;
    const hubIp = this.ipToInt(hubIpStr);

    for (let current = base + 2; current <= max; current++) {
      if (current === hubIp) continue;
      const candidate = this.intToIp(current);
      if (!used.has(candidate)) {
        return candidate;
      }
    }

    throw new InternalServerErrorException(
      `Nenhum IP livre no range ${networkBase}/16`,
    );
  }

  private async registerHubPeer(publicKey: string, tunnelIp: string): Promise<void> {
    try {
      await this.execHub(['add', publicKey, tunnelIp]);
    } catch (err) {
      this.logger.error(
        `Falha ao registrar peer no hub WireGuard: ${(err as Error).message}`,
      );
      throw new InternalServerErrorException('Falha ao registrar peer no hub WireGuard');
    }
  }

  private normalizeRouterOsVersion(version?: string): RouterOsVersion {
    return version === '6' ? '6' : '7';
  }

  private isOpenVpnPeer(peer: VpnPeer): boolean {
    return peer.routeros_version === '6';
  }

  private generateOvpnPublicKey(): string {
    return `OV${crypto.randomBytes(21).toString('base64url')}`;
  }

  private generateOvpnPassword(): string {
    return crypto.randomBytes(18).toString('base64url');
  }

  private async registerOvpnPeer(
    slug: string,
    tunnelIp: string,
    password: string,
  ): Promise<void> {
    try {
      await this.execHostScript(OVPN_PEER_SCRIPT, ['add', slug, tunnelIp, password]);
    } catch (err) {
      this.logger.error(
        `Falha ao registrar peer OpenVPN: ${(err as Error).message}`,
      );
      throw new InternalServerErrorException('Falha ao registrar peer OpenVPN no hub');
    }
  }

  private async removeOvpnPeer(slug: string): Promise<void> {
    try {
      await this.execHostScript(OVPN_PEER_SCRIPT, ['remove', slug]);
    } catch (err) {
      this.logger.warn(
        `Falha ao remover peer OpenVPN (${slug}): ${(err as Error).message}`,
      );
    }
  }

  /** Identidade OpenVPN unica por NAS (evita conflito entre varios NAS do mesmo provedor). */
  private ovpnPeerIdentity(peer: VpnPeer): string {
    if (peer.nas_id != null) {
      return `${peer.provider_slug}__nas${peer.nas_id}`;
    }
    return peer.provider_slug;
  }

  private async unregisterPeerFromHub(peer: VpnPeer): Promise<void> {
    if (this.isOpenVpnPeer(peer)) {
      await this.removeOvpnPeer(this.ovpnPeerIdentity(peer));
      return;
    }
    await this.removeHubPeer(peer.public_key, peer.tunnel_ip);
  }

  private async registerPeerOnHub(
    peer: VpnPeer,
    credentials: { publicKey?: string; privateKey?: string; ovpnPassword?: string },
  ): Promise<void> {
    if (this.isOpenVpnPeer(peer)) {
      if (!credentials.ovpnPassword) {
        throw new InternalServerErrorException('Senha OpenVPN ausente');
      }
      await this.registerOvpnPeer(
        this.ovpnPeerIdentity(peer),
        peer.tunnel_ip,
        credentials.ovpnPassword,
      );
      return;
    }
    if (!credentials.publicKey) {
      throw new InternalServerErrorException('Chave publica WireGuard ausente');
    }
    await this.registerHubPeer(credentials.publicKey, peer.tunnel_ip);
  }

  private peerHasCredentials(peer: VpnPeer): boolean {
    if (this.isOpenVpnPeer(peer)) {
      return !!peer.ovpn_password_encrypted;
    }
    return !!peer.private_key_encrypted;
  }

  private linhasServicoApi(origem: string): string[] {
    // O nome do campo muda entre versoes (available-from ou address).
    // Os dois ficam dentro de string para o /import nao recusar o arquivo
    // ao validar um parametro que esse RouterOS nao tem.
    const novo = `/ip service set api disabled=no available-from=${origem}/32`;
    const antigo = `/ip service set api disabled=no address=${origem}/32`;
    return [
      ':do {',
      `  :local cmd [:parse "${novo}"]`,
      '  $cmd',
      '} on-error={',
      `  :local cmd [:parse "${antigo}"]`,
      '  $cmd',
      '}',
    ];
  }

  private linhasFirewall(iface: string): string[] {
    const regras = [
      `add chain=input action=accept in-interface=${iface} comment=provix-vpn-in`,
      `add chain=output action=accept out-interface=${iface} comment=provix-vpn-out`,
      `add chain=forward action=accept in-interface=${iface} comment=provix-vpn-fwd-in`,
      `add chain=forward action=accept out-interface=${iface} comment=provix-vpn-fwd-out`,
      `add chain=input action=accept protocol=tcp dst-port=8728 in-interface=${iface} comment=provix-api`,
    ];
    return [
      '/ip firewall filter',
      'remove [find comment="provix-vpn-in"]',
      'remove [find comment="provix-vpn-out"]',
      'remove [find comment="provix-vpn-fwd-in"]',
      'remove [find comment="provix-vpn-fwd-out"]',
      'remove [find comment="provix-api"]',
      ':if ([:len [find]] > 0) do={',
      ...regras.map((regra) => `${regra} place-before=0`),
      '} else={',
      ...regras,
      '}',
    ];
  }

  private montarScriptRouterOSv7(peer: VpnPeer, privateKey: string): string {
    return [
      '# Provix VPN — RouterOS 7.1+ (WireGuard)',
      '/interface wireguard',
      'remove [find name="wg-provix"]',
      `add listen-port=${MIKROTIK_LISTEN_PORT} name=wg-provix private-key="${privateKey}"`,
      '',
      '/ip address',
      'remove [find interface=wg-provix]',
      `add address=${peer.tunnel_ip}/32 interface=wg-provix`,
      '',
      '/interface wireguard peers',
      'remove [find interface=wg-provix]',
      `add allowed-address=${TUNNEL_NETWORK} endpoint-address=${HUB_ENDPOINT} endpoint-port=${HUB_PORT} interface=wg-provix persistent-keepalive=25s public-key="${HUB_PUBLIC_KEY}"`,
      '',
      '/ip route',
      'remove [find comment="provix-vpn"]',
      `add dst-address=${TUNNEL_NETWORK} gateway=wg-provix comment=provix-vpn`,
      '',
      ...this.linhasServicoApi('10.50.0.1'),
      '',
      ...this.linhasFirewall('wg-provix'),
    ].join('\n');
  }

  private montarScriptRouterOSv6(peer: VpnPeer, ovpnPassword: string): string {
    const identidade = this.ovpnPeerIdentity(peer);
    // Uma linha só. O RouterOS valida o arquivo inteiro: cipher=aes256
    // (nome do RouterOS 6) quebra o import no RouterOS 7 mesmo dentro de else.
    // O hub OpenVPN é UDP e negocia AES-256-GCM.
    return [
      '# Provix VPN — OpenVPN',
      '/interface ovpn-client remove [find name="provix-vpn"]',
      `/interface ovpn-client add name=provix-vpn connect-to=${HUB_ENDPOINT} port=${OVPN_PORT} mode=ip protocol=udp user=${identidade} password="${ovpnPassword}" auth=sha1 add-default-route=no disabled=no cipher=aes256-gcm`,
      '',
      '/ip route',
      'remove [find comment="provix-vpn"]',
      `add dst-address=10.51.0.0/16 gateway=provix-vpn comment=provix-vpn`,
      '',
      ...this.linhasServicoApi('10.51.0.1'),
      '',
      ...this.linhasFirewall('provix-vpn'),
    ].join('\n');
  }

  private montarScriptRouterOS(peer: VpnPeer): string {
    if (this.isOpenVpnPeer(peer)) {
      if (!peer.ovpn_password_encrypted) {
        throw new NotFoundException();
      }
      return this.montarScriptRouterOSv6(
        peer,
        decrypt(peer.ovpn_password_encrypted),
      );
    }
    if (!peer.private_key_encrypted) {
      throw new NotFoundException();
    }
    return this.montarScriptRouterOSv7(peer, decrypt(peer.private_key_encrypted));
  }

  private async removeHubPeer(publicKey: string, tunnelIp: string): Promise<void> {
    try {
      await this.execHub(['remove', publicKey, tunnelIp]);
    } catch (err) {
      this.logger.warn(
        `Falha ao remover peer do hub (${publicKey.slice(0, 8)}...): ${(err as Error).message}`,
      );
    }
  }

  private async assertNasExists(providerSlug: string, nasId: number): Promise<void> {
    const schema = this.providerSchema(providerSlug);
    const rows = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.\`nas\` WHERE id = ? AND type = 'mikrotik_api' LIMIT 1`,
      [nasId],
    );
    if (!rows?.length) {
      throw new NotFoundException(`NAS ${nasId} nao encontrado`);
    }
  }

  async gerarPeer(
    providerSlug: string,
    nasId: number,
    routerosVersionInput?: string,
  ): Promise<GerarPeerResult> {
    await this.assertNasExists(providerSlug, nasId);
    const routerosVersion = this.normalizeRouterOsVersion(routerosVersionInput);
    const existing = await this.vpnPeerRepository.findOne({
      where: { provider_slug: providerSlug, nas_id: nasId },
    });
    const backup = existing ? ({ ...existing } as VpnPeer) : null;

    if (existing?.status === 'active') {
      await this.unregisterPeerFromHub(existing);
      existing.status = 'revoked';
      await this.vpnPeerRepository.save(existing);
    }

    const tunnelIp = await this.allocateTunnelIp(existing?.id, routerosVersion);
    const provisioningToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    let publicKey = '';
    let privateKey: string | null = null;
    let ovpnPassword: string | null = null;

    if (routerosVersion === '6') {
      publicKey = this.generateOvpnPublicKey();
      ovpnPassword = this.generateOvpnPassword();
    } else {
      const keys = await this.generateWireGuardKeyPair();
      publicKey = keys.publicKey;
      privateKey = keys.privateKey;
    }

    let peer: VpnPeer | undefined;
    let hubRegistered = false;

    try {
      if (existing?.status === 'pending') {
        await this.unregisterPeerFromHub(existing);
      }

      const peerData: Partial<VpnPeer> = {
        nas_id: nasId,
        tunnel_ip: tunnelIp,
        public_key: publicKey,
        routeros_version: routerosVersion,
        private_key_encrypted: privateKey ? encrypt(privateKey) : null,
        ovpn_password_encrypted: ovpnPassword ? encrypt(ovpnPassword) : null,
        status: 'pending',
        provisioning_token: provisioningToken,
        provisioning_token_expires_at: expiresAt,
        provisioning_token_used_at: null,
        last_handshake_at: null,
      };

      if (existing) {
        Object.assign(existing, peerData);
        peer = await this.vpnPeerRepository.save(existing);
      } else {
        peer = await this.vpnPeerRepository.save(
          this.vpnPeerRepository.create({
            provider_slug: providerSlug,
            nas_id: nasId,
            ...peerData,
          }),
        );
      }

      await this.registerPeerOnHub(peer, {
        publicKey,
        ovpnPassword: ovpnPassword ?? undefined,
      });
      hubRegistered = true;
    } catch (err) {
      if (hubRegistered && peer) {
        await this.unregisterPeerFromHub(peer);
      }
      await this.rollbackPeerCreation(peer?.id, backup);
      throw err;
    }

    return {
      id: peer.id,
      downloadUrl: `${this.apiBaseUrl()}/vpn/provisioning/${provisioningToken}`,
      routerosVersion,
    };
  }

  private async rollbackPeerCreation(
    peerId: number | undefined,
    backup: VpnPeer | null,
  ): Promise<void> {
    try {
      if (backup) {
        await this.vpnPeerRepository.save(backup);
        if (backup.status === 'active' || backup.status === 'pending') {
          await this.registerPeerOnHub(backup, {
            publicKey: backup.public_key,
            ovpnPassword: backup.ovpn_password_encrypted
              ? decrypt(backup.ovpn_password_encrypted)
              : undefined,
          });
        }
      } else if (peerId) {
        await this.vpnPeerRepository.delete(peerId);
      }
    } catch (rollbackErr) {
      this.logger.error(
        `Falha no rollback do peer VPN (id=${peerId}): ${(rollbackErr as Error).message}`,
      );
    }
  }

  private providerSchema(providerSlug: string): string {
    return `provix_isp_${providerSlug}`;
  }

  private async syncNasVpnTunnel(
    providerSlug: string,
    nasId: number,
    tunnelIp: string,
    queryRunner: ReturnType<DataSource['createQueryRunner']>,
  ): Promise<void> {
    const schema = this.providerSchema(providerSlug);
    const result = await queryRunner.query(
      `
      UPDATE \`${schema}\`.\`nas\`
      SET connection_type = 'vpn', vpn_tunnel_ip = ?, updated_at = NOW()
      WHERE id = ? AND type = 'mikrotik_api'
    `,
      [tunnelIp, nasId],
    );
    const affected = result?.affectedRows ?? 0;
    if (affected === 0) {
      throw new Error(
        `NAS ${nasId} nao encontrado em ${schema} para vincular ao tunel ${tunnelIp}`,
      );
    }
    this.logger.log(
      `NAS ${nasId} atualizado para VPN em ${schema}: vpn_tunnel_ip=${tunnelIp}`,
    );
  }

  async reemitirTokenProvisionamento(
    providerSlug: string,
    nasId: number,
  ): Promise<GerarPeerResult> {
    const peer = await this.vpnPeerRepository.findOne({
      where: { provider_slug: providerSlug, nas_id: nasId },
    });

    if (
      !peer ||
      !this.peerHasCredentials(peer) ||
      (peer.status !== 'active' && peer.status !== 'pending')
    ) {
      throw new NotFoundException();
    }

    const provisioningToken = crypto.randomBytes(32).toString('hex');
    peer.provisioning_token = provisioningToken;
    peer.provisioning_token_expires_at = new Date(Date.now() + 60 * 60 * 1000);
    peer.provisioning_token_used_at = null;
    await this.vpnPeerRepository.save(peer);

    return {
      id: peer.id,
      downloadUrl: `${this.apiBaseUrl()}/vpn/provisioning/${provisioningToken}`,
      routerosVersion: peer.routeros_version ?? '7',
    };
  }

  async obterScriptAtivo(providerSlug: string, nasId: number): Promise<string> {
    const peer = await this.vpnPeerRepository.findOne({
      where: { provider_slug: providerSlug, nas_id: nasId },
    });

    if (
      !peer ||
      (peer.status !== 'active' && peer.status !== 'pending') ||
      !this.peerHasCredentials(peer)
    ) {
      throw new NotFoundException();
    }

    return this.montarScriptRouterOS(peer);
  }

  async gerarScriptRouterOS(token: string): Promise<string> {
    const peer = await this.vpnPeerRepository.findOne({
      where: { provisioning_token: token },
    });

    if (
      !peer ||
      peer.nas_id == null ||
      !peer.provisioning_token_expires_at ||
      peer.provisioning_token_used_at ||
      peer.provisioning_token_expires_at.getTime() < Date.now() ||
      !this.peerHasCredentials(peer)
    ) {
      throw new NotFoundException();
    }

    const script = this.montarScriptRouterOS(peer);

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      await this.syncNasVpnTunnel(
        peer.provider_slug,
        peer.nas_id,
        peer.tunnel_ip,
        queryRunner,
      );

      peer.provisioning_token_used_at = new Date();
      peer.status = 'active';
      await queryRunner.manager.getRepository(VpnPeer).save(peer);

      await queryRunner.commitTransaction();
    } catch (err) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `Falha ao concluir provisionamento VPN (peer ${peer.id}, slug ${peer.provider_slug}, nas ${peer.nas_id}): ${(err as Error).message}`,
      );
      throw new NotFoundException();
    } finally {
      await queryRunner.release();
    }

    return script;
  }

  async atualizarUltimoHandshake(
    providerSlug: string,
    timestamp: Date,
    nasId?: number,
  ): Promise<void> {
    const where: { provider_slug: string; status: 'active'; nas_id?: number } = {
      provider_slug: providerSlug,
      status: 'active',
    };
    if (nasId != null) where.nas_id = nasId;
    await this.vpnPeerRepository.update(where, { last_handshake_at: timestamp });
  }

  /**
   * Le o handshake real do hub WireGuard (script dump, interface wg-mikrotik) e sincroniza no banco.
   * Formato dump (peer): public-key, psk, endpoint, allowed-ips, latest-handshake, rx, tx, keepalive
   */
  private async syncWireGuardHandshake(peer: VpnPeer): Promise<Date | null> {
    if (this.isOpenVpnPeer(peer) || !peer.public_key) return peer.last_handshake_at;

    try {
      const stdout = await this.execHub(['dump']);
      const lines = stdout.trim().split('\n').slice(1);
      for (const line of lines) {
        const cols = line.split('\t');
        if (cols[0] !== peer.public_key) continue;
        const ts = Number.parseInt(cols[4] || '0', 10);
        if (!Number.isFinite(ts) || ts <= 0) {
          return null;
        }
        const handshakeAt = new Date(ts * 1000);
        if (
          !peer.last_handshake_at ||
          peer.last_handshake_at.getTime() !== handshakeAt.getTime()
        ) {
          peer.last_handshake_at = handshakeAt;
          await this.vpnPeerRepository.update(
            { id: peer.id },
            { last_handshake_at: handshakeAt },
          );
        }
        return handshakeAt;
      }
    } catch (err) {
      this.logger.warn(
        `Falha ao ler handshake WireGuard (peer ${peer.id}): ${(err as Error).message}`,
      );
    }
    return peer.last_handshake_at;
  }

  private tokenDisponivel(peer: VpnPeer): boolean {
    return (
      !!peer.provisioning_token &&
      !peer.provisioning_token_used_at &&
      !!peer.provisioning_token_expires_at &&
      peer.provisioning_token_expires_at.getTime() > Date.now()
    );
  }

  async getNasStatus(
    providerSlug: string,
    nasId: number,
  ): Promise<VpnPeerStatusResult> {
    const peer = await this.vpnPeerRepository.findOne({
      where: { provider_slug: providerSlug, nas_id: nasId },
    });

    if (!peer || peer.status === 'revoked') {
      return {
        status: 'none',
        last_handshake_at: null,
        peer_status: null,
        tunnel_ip: null,
        token_available: false,
        token_expires_at: null,
        routeros_version: null,
      };
    }

    const tokenAvailable = this.tokenDisponivel(peer);
    const base = {
      tunnel_ip: peer.tunnel_ip,
      token_available: tokenAvailable,
      token_expires_at: peer.provisioning_token_expires_at,
      routeros_version: peer.routeros_version ?? '7',
    };

    if (peer.status === 'pending') {
      return {
        ...base,
        status: 'none',
        last_handshake_at: null,
        peer_status: 'pending',
      };
    }

    const lastHandshake = await this.syncWireGuardHandshake(peer);
    const connected =
      lastHandshake != null &&
      Date.now() - lastHandshake.getTime() <= HANDSHAKE_CONNECTED_SECONDS * 1000;

    return {
      ...base,
      status: connected ? 'connected' : 'disconnected',
      last_handshake_at: lastHandshake,
      peer_status: peer.status,
    };
  }
}
