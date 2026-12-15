/** Comandos obrigatorios antes de enable/config — evita modo interativo caractere a caractere */
export const HUAWEI_TERMINAL_INIT_COMMANDS = [
  'undo interactive',
  'undo smart',
  'scroll',
] as const;

/** Remove cores e sequencias de cursor do terminal Huawei. */
export function stripAnsiEscapes(value: string): string {
  return String(value || '')
    .replace(/\u001B\[[0-9;?]*[A-Za-z]/g, '')
    .replace(/\u001B\][^\u0007]*(?:\u0007|\u001B\\)/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function isHuaweiBootstrapCommand(line: string): boolean {
  const cmd = line.trim().toLowerCase();
  return (
    cmd === 'enable' ||
    cmd === 'config' ||
    cmd === 'save' ||
    HUAWEI_TERMINAL_INIT_COMMANDS.some((c) => c === cmd)
  );
}

export function isDisplayAutofindComplete(output: string, script: string): boolean {
  if (!/\bdisplay ont autofind\b/i.test(script)) return false;
  if (/The number of GPON autofind ONT is/i.test(output)) return true;
  if (/automatically found ONTs do not exist/i.test(output)) return true;
  if (/Ont SN\s*:/i.test(output)) return true;
  if (/F\/S\/P\s*:/i.test(output) && /Number\s*:\s*\d+/i.test(output)) return true;
  return false;
}

export function filterHuaweiScriptLines(scriptText: string): string[] {
  return scriptText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !isHuaweiBootstrapCommand(l));
}

export interface HuaweiProvisionData {
  slot: number;
  port: number;
  ont_id?: number;
  serial_number: string;
  lineprofile: string;
  srvprofile: string;
  vlan: number;
  pppoe_login: string;
  /** GEM index do line-profile na OLT (padrao 1) */
  gemport?: number;
  /** So true envia TR-069 e ipconfig. Ausente ou false mantem o script atual. */
  configure_wan?: boolean;
  pppoe_password?: string;
  /** NULL ou ausente: nao envia ont tr069-server-config */
  tr069_profile_id?: number | null;
  /** NULL ou ausente: nao envia ont wan-config. internet-config segue. */
  wan_profile_id?: number | null;
}

const HUAWEI_PPPOE_REJECTED = /[\s"'?\u0000-\u001F\u007F]/;

export function maskPppoePassword(text: string, password: string | null | undefined): string {
  const secret = String(password ?? '');
  if (!secret || !text) return text || '';
  return String(text).split(secret).join('***');
}

export function huaweiConfigureWanBlockReason(
  vendor: string | null | undefined,
  login: unknown,
  password: unknown,
): string | null {
  if ((vendor || 'huawei') !== 'huawei') {
    return 'Configurar WAN só está disponível para OLT Huawei.';
  }
  const user = String(login ?? '');
  const pass = String(password ?? '');
  if (!user.trim() || !pass.trim()) {
    return 'Contrato sem login/senha PPPoE. Preencha o PPPoE do contrato para liberar com Configurar WAN.';
  }
  if (HUAWEI_PPPOE_REJECTED.test(user) || HUAWEI_PPPOE_REJECTED.test(pass)) {
    return 'Login ou senha PPPoE com caractere não aceito pela OLT Huawei (espaço, aspas ou ?). Ajuste o PPPoE do contrato.';
  }
  return null;
}

export function isHuaweiWanCommandLine(line: string): boolean {
  return /\bont\s+(?:tr069-server-config|ipconfig|internet-config|wan-config)\b/i.test(line);
}

/** Trecho da saida de ont tr069-server-config ou ont ipconfig. Null = segue a liberacao. */
export function detectHuaweiWanCommandFailure(text: string): string | null {
  if (!text) return null;
  const patterns = [
    /Failure\s*:[^\n]*/i,
    /%\s*Parameter error[^\n]*/i,
    /%\s*Unknown command[^\n]*/i,
    /\bError\b[^\n]*/i,
  ];
  for (const line of String(text).split(/\r?\n/)) {
    for (const pattern of patterns) {
      const match = line.match(pattern);
      if (match) return match[0].trim();
    }
  }
  return null;
}

/** Huawei confirmou que a ONT informada nao esta cadastrada. */
export function isOntAbsentOnOlt(output: string): boolean {
  return /\bONT does not exist\b/i.test(String(output || ''));
}

/** undo service-port sem service-port, ou ONT ja ausente: nao e falha fatal. */
export function isBenignMissingServicePortFailure(output: string): boolean {
  const failures = String(output || '').match(/Failure\s*:[^\n]*/gi) || [];
  if (!failures.length) return false;
  return failures.every(
    (line) => /service virtual port/i.test(line) || isOntAbsentOnOlt(line),
  );
}

export const DEFAULT_HUAWEI_GEMPORT = 1;

/** GEM index definido na linha service-port do template (ex.: Campestre usa gemport 200) */
export function parseTemplateGemport(script: unknown): number | undefined {
  const match = String(script || '').match(/\bservice-port\b[^\n]*\bgemport\s+(\d{1,4})\b/i);
  if (!match) return undefined;
  const gemport = parseInt(match[1], 10);
  return Number.isNaN(gemport) ? undefined : gemport;
}

function resolveGemport(data: HuaweiProvisionData): number {
  return data.gemport != null && data.gemport >= 0 ? data.gemport : DEFAULT_HUAWEI_GEMPORT;
}

function buildServicePortLine(data: HuaweiProvisionData, ontId: number): string {
  return `service-port vlan ${data.vlan} gpon 0/${data.slot}/${data.port} ont ${ontId} gemport ${resolveGemport(data)} multi-service user-vlan ${data.vlan} tag-transform translate`;
}

function buildWanCommandLines(data: HuaweiProvisionData, ontId: number): string[] {
  if (data.configure_wan !== true) return [];
  const lines: string[] = [];
  if (data.tr069_profile_id != null && Number.isFinite(Number(data.tr069_profile_id))) {
    lines.push(
      `ont tr069-server-config ${data.port} ${ontId} profile-id ${Number(data.tr069_profile_id)}`,
    );
  }
  lines.push(
    `ont ipconfig ${data.port} ${ontId} ip-index 0 pppoe vlan ${data.vlan} user-account username ${String(data.pppoe_login || '')} password ${String(data.pppoe_password || '')}`,
  );
  lines.push(`ont internet-config ${data.port} ${ontId} ip-index 0`);
  if (data.wan_profile_id != null && Number.isFinite(Number(data.wan_profile_id))) {
    lines.push(
      `ont wan-config ${data.port} ${ontId} ip-index 0 profile-id ${Number(data.wan_profile_id)}`,
    );
  }
  return lines;
}

export interface HuaweiRemoveData {
  slot: number;
  port: number;
  ont_id: number;
}

export type HuaweiResetData = HuaweiRemoveData;

/** Fase 1 — interface gpon + ont add (sem quit; Huawei faz native-vlan na mesma sessao) */
export function buildProvisionPhase1(data: HuaweiProvisionData): string {
  const login = String(data.pppoe_login || '').replace(/"/g, '');
  return [
    `interface gpon 0/${data.slot}`,
    `ont add ${data.port} sn-auth ${data.serial_number} omci ont-lineprofile-id ${data.lineprofile} ont-srvprofile-id ${data.srvprofile} desc "${login}"`,
  ].join('\n');
}

/** Fase 2 apos ont add OK — ainda dentro de config-if-gpon (sem re-entrar interface) */
export function buildProvisionPhase2InGponSession(
  data: HuaweiProvisionData,
  ontId: number,
): string {
  return [
    ...buildWanCommandLines(data, ontId),
    `ont port native-vlan ${data.port} ${ontId} eth 1 vlan ${data.vlan}`,
    'quit',
    buildServicePortLine(data, ontId),
  ].join('\n');
}

/** Fase 2 quando ont add falhou (ONU ja na OLT) — entra interface gpon de novo */
export function buildProvisionPhase2FromConfig(
  data: HuaweiProvisionData,
  ontId: number,
): string {
  return [
    `interface gpon 0/${data.slot}`,
    ...buildWanCommandLines(data, ontId),
    `ont port native-vlan ${data.port} ${ontId} eth 1 vlan ${data.vlan}`,
    'quit',
    buildServicePortLine(data, ontId),
  ].join('\n');
}

/** Fase 2 — apos ont add OK ja estamos em config-if-gpon; senao entra interface de novo */
export function buildProvisionPhase2(
  data: HuaweiProvisionData,
  ontId: number,
  output = '',
): string {
  if (/success\s*:\s*1/i.test(output) && /ONTID\s*:\s*\d+/i.test(output)) {
    return buildProvisionPhase2InGponSession(data, ontId);
  }
  return buildProvisionPhase2FromConfig(data, ontId);
}

/** ont add falhou — ONU ja cadastrada na OLT */
export function isOntAddFailureOutput(output: string): boolean {
  if (!/\bont add\b/i.test(output)) return false;
  if (/success\s*:\s*1/i.test(output) && /ONTID\s*:\s*\d+/i.test(output)) return false;
  return (
    /Failure\s*:/i.test(output) ||
    /success\s*:\s*0/i.test(output) ||
    /already exist/i.test(output) ||
    /has been used/i.test(output) ||
    /serial number.*exist/i.test(output) ||
    /The ONT is being used/i.test(output)
  );
}

/** ont add recusado porque esse serial ja esta autorizado em alguma porta. */
export function isSnAlreadyExistsOutput(output: string): boolean {
  return /\bSN already exists\b/i.test(String(output || ''));
}

/** ONTID devolvido por um ont add com success: 1. Nao usa ID antigo do contrato. */
export function parseProvisionedOntId(output: string): number | null {
  const text = String(output || '');
  if (!/success\s*:\s*1/i.test(text)) return null;
  const match = text.match(/ONTID\s*:\s*(\d+)/i);
  if (!match) return null;
  const ontId = parseInt(match[1], 10);
  return Number.isNaN(ontId) ? null : ontId;
}

export interface HuaweiOntLocation {
  slot: number;
  port: number;
  ont_id: number;
}

export function buildDisplayOntBySnCommand(serial: string): string {
  const sn = String(serial || '').replace(/[^A-Za-z0-9]/g, '');
  return `display ont info by-sn ${sn}`;
}

/** Porta e ONT ID reais a partir de display ont info by-sn. */
export function parseOntInfoBySn(output: string): HuaweiOntLocation | null {
  const text = String(output || '');
  const fsp = /F\/S\/P\s*:\s*\d+\s*\/\s*(\d+)\s*\/\s*(\d+)/i.exec(text);
  if (!fsp) return null;
  const ont = /ONT-ID\s*:\s*(\d+)/i.exec(text.slice(fsp.index));
  if (!ont) return null;
  const slot = parseInt(fsp[1], 10);
  const port = parseInt(fsp[2], 10);
  const ontId = parseInt(ont[1], 10);
  if ([slot, port, ontId].some((n) => Number.isNaN(n))) return null;
  return { slot, port, ont_id: ontId };
}

export function isDisplayOntBySnComplete(output: string, script: string): boolean {
  if (!/\bdisplay ont info by-sn\b/i.test(script)) return false;
  if (parseOntInfoBySn(output)) return true;
  return /Failure\s*:/i.test(output);
}

/** ont reset executado sem Failure imediato */
export function isOntResetOutputOk(output: string): boolean {
  const idx = output.toLowerCase().lastIndexOf('ont reset');
  if (idx < 0) return false;
  const tail = output.slice(idx, idx + 500);
  return /\bont reset\b/i.test(tail) && !/Failure\s*:/i.test(tail);
}

export function isResetFromOltOk(output: string, success: boolean): boolean {
  if (!success) return false;
  return isOntResetOutputOk(output);
}

/** ont delete executado sem Failure, ou OLT respondeu que a ONT nao existe */
export function isOntDeleteOutputOk(output: string): boolean {
  const idx = output.toLowerCase().lastIndexOf('ont delete');
  if (idx < 0) return false;
  const tail = output.slice(idx, idx + 500);
  if (!/\bont delete\b/i.test(tail)) return false;
  if (!/Failure\s*:/i.test(tail)) return true;
  return isOntAbsentOnOlt(tail);
}

/**
 * Remocao OK na OLT.
 * "The ONT does not exist" no undo service-port ou no ont delete tambem e sucesso:
 * a ONU ja saiu da OLT e o cadastro do contrato deve ser removido.
 */
export function isRemoveFromOltOk(output: string, success: boolean): boolean {
  const text = String(output || '');
  const removeAttempted = /\bont delete\b/i.test(text) || /\bundo service-port\b/i.test(text);
  if (removeAttempted && isOntAbsentOnOlt(text)) return true;
  if (!success) return false;
  if (isOntDeleteOutputOk(text)) return true;
  const idx = text.toLowerCase().lastIndexOf('undo service-port');
  if (idx < 0) return false;
  const tail = text.slice(idx, idx + 400);
  return /\bundo service-port\b/i.test(tail) && !/Failure\s*:/i.test(tail);
}

export function isDisplayServicePortEmpty(output: string): boolean {
  return (
    /No service virtual port/i.test(output) ||
    /Failure:.*service virtual port/i.test(output) ||
    /Total\s*:\s*0/i.test(output)
  );
}

export function isServicePortCommandOk(output: string): boolean {
  if (!/\bservice-port\b/i.test(output)) return false;
  const regex = /\bservice-port\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(output)) !== null) {
    const chunk = output.slice(match.index, match.index + 800);
    if (/% Unknown command/i.test(chunk)) continue;
    if (/Failure\s*:/i.test(chunk)) continue;
    return true;
  }
  return false;
}

/** native-vlan executado — Failure: Make configuration repeatedly = ja configurado */
export function isNativeVlanOutputOk(output: string): boolean {
  const idx = output.toLowerCase().lastIndexOf('ont port native-vlan');
  if (idx < 0) return true;
  const tail = output.slice(idx, idx + 600);
  if (/Make configuration repeatedly/i.test(tail)) return true;
  return /\bont port native-vlan\b/i.test(tail) && !/Failure\s*:/i.test(tail);
}

/**
 * Provisionamento OK na OLT pelo log SSH — independente de timeout da sessao.
 * MA5800 nao retorna Success no service-port; basta voltar ao (config)# sem Failure.
 */
export function isProvisionFromOltOk(output: string): boolean {
  if (!output?.trim()) return false;
  if (!isServicePortCommandOk(output) || !isNativeVlanOutputOk(output)) return false;

  const ontAdded =
    /success\s*:\s*1/i.test(output) && /ONTID\s*:\s*\d+/i.test(output);
  const ontAlreadyOnOlt = isOntAddFailureOutput(output);

  const phase2Only =
    /\bont port native-vlan\b/i.test(output) &&
    /\bservice-port\b/i.test(output);

  return ontAdded || ontAlreadyOnOlt || phase2Only;
}

export function buildDisplayServicePortCommand(data: HuaweiRemoveData): string {
  const slot = Number(data.slot);
  const port = Number(data.port);
  const ontId = Number(data.ont_id);
  return `display service-port port 0/${slot}/${port} ont ${ontId}`;
}

/** Fallback quando display nao retorna INDEX — keyword port obrigatoria na MA5800 */
export function buildUndoServicePortCommand(data: HuaweiRemoveData): string {
  const slot = Number(data.slot);
  const port = Number(data.port);
  const ontId = Number(data.ont_id);
  return `undo service-port port 0/${slot}/${port} ont ${ontId}`;
}

export function buildUndoServicePortByIndex(index: number): string {
  return `undo service-port ${index}`;
}

/** Extrai INDEX da saida de display service-port port ... ont ... */
export function parseServicePortIndexes(output: string): number[] {
  const indexes: number[] = [];
  for (const line of output.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || /INDEX/i.test(line) || /^-+$/.test(trimmed)) continue;
    const m = line.match(/^\s*(\d{1,6})\s+(\d{1,4})\s+(?:common|vlan|tag)/i);
    if (m) {
      const idx = parseInt(m[1], 10);
      if (idx > 0 && idx < 100000) indexes.push(idx);
    }
  }
  return [...new Set(indexes)];
}

export function buildRemovePhase2Script(
  data: HuaweiRemoveData,
  displayOutput: string,
): string {
  const indexes = parseServicePortIndexes(displayOutput);
  const undoLines =
    indexes.length > 0
      ? indexes.map(buildUndoServicePortByIndex)
      : [buildUndoServicePortCommand(data)];

  return [
    ...undoLines,
    `interface gpon 0/${data.slot}`,
    `ont delete ${data.port} ${data.ont_id}`,
    'quit',
  ].join('\n');
}

export function buildRemoveScript(data: HuaweiRemoveData): string {
  return buildRemovePhase2Script(data, '');
}

/** Reinicia a ONU na Huawei — nao apaga provisionamento */
export function buildResetScript(data: HuaweiResetData): string {
  return [
    `interface gpon 0/${data.slot}`,
    `ont reset ${data.port} ${data.ont_id}`,
    'quit',
  ].join('\n');
}

/** Script completo para preview (ont_id informado ou retornado pela OLT) */
export function buildProvisionScriptPreview(data: HuaweiProvisionData, ontId: number): string {
  const login = String(data.pppoe_login || '').replace(/"/g, '');
  return [
    `interface gpon 0/${data.slot}`,
    `ont add ${data.port} sn-auth ${data.serial_number} omci ont-lineprofile-id ${data.lineprofile} ont-srvprofile-id ${data.srvprofile} desc "${login}"`,
    ...buildWanCommandLines(data, ontId),
    `ont port native-vlan ${data.port} ${ontId} eth 1 vlan ${data.vlan}`,
    'quit',
    buildServicePortLine(data, ontId),
  ].join('\n');
}

export const DEFAULT_PROVISION_TEMPLATE = `interface gpon 0/{slot}
ont add {port} sn-auth {serial_number} omci ont-lineprofile-id {lineprofile} ont-srvprofile-id {srvprofile} desc "{pppoe_login}"
ont port native-vlan {port} {ont_id} eth 1 vlan {vlan}
quit
service-port vlan {vlan} gpon 0/{slot}/{port} ont {ont_id} gemport 1 multi-service user-vlan {vlan} tag-transform translate`;

export const DEFAULT_REMOVE_TEMPLATE = `display service-port port 0/{slot}/{port} ont {ont_id}
undo service-port {index}
interface gpon 0/{slot}
ont delete {port} {ont_id}
quit`;

export const DEFAULT_RESET_TEMPLATE = `interface gpon 0/{slot}
ont reset {port} {ont_id}
quit`;

/** Remove banner Huawei do log — guarda so comandos e respostas uteis */
export function trimOltSessionLog(output: string, maxLen = 6000): string {
  if (!output?.trim()) return '';
  const markers = [
    /(?:^|\n)OLT[^\n]*>\s*enable\s/m,
    /(?:^|\n)[^\n]*\(config\)#\s*(?:interface gpon|display |ont |undo |service-port)/m,
  ];
  let start = 0;
  for (const re of markers) {
    const m = output.match(re);
    if (m && m.index != null) {
      start = m.index + (m[0].startsWith('\n') ? 1 : 0);
      break;
    }
  }
  const trimmed = output.slice(start).trimStart();
  if (trimmed.length <= maxLen) return trimmed;
  return `...\n${trimmed.slice(-maxLen)}`;
}
