import { Injectable, Logger } from '@nestjs/common';
import { Client, Algorithms } from 'ssh2';
import { HuaweiAccessProtocol, openHuaweiTelnet } from './huawei-telnet';
import {
  buildDisplayOntBySnCommand,
  buildDisplayServicePortCommand,
  buildProvisionPhase1,
  buildProvisionPhase2,
  buildProvisionPhase2FromConfig,
  buildRemovePhase2Script,
  buildRemoveScript,
  buildResetScript,
  HuaweiProvisionData,
  HuaweiRemoveData,
  HuaweiResetData,
  HUAWEI_TERMINAL_INIT_COMMANDS,
  filterHuaweiScriptLines,
  isDisplayAutofindComplete,
  isDisplayServicePortEmpty,
  detectHuaweiWanCommandFailure,
  isBenignMissingServicePortFailure,
  isDisplayOntBySnComplete,
  isHuaweiWanCommandLine,
  isOntAbsentOnOlt,
  isOntAddFailureOutput,
  isSnAlreadyExistsOutput,
  maskPppoePassword,
  parseServicePortIndexes,
  stripAnsiEscapes,
} from './olt-huawei-scripts';

export interface SshScriptOptions {
  enablePassword?: string;
  /** undo interactive / undo smart / scroll apos config (padrao: true) */
  terminalInit?: boolean;
  /** Comando save ao concluir com sucesso */
  saveOnComplete?: boolean;
  /** Entrar em enable antes do script (padrao: auto-detecta prompt >) */
  needEnable?: boolean;
  /** Entrar em config antes do script */
  needConfig?: boolean;
  timeoutMs?: number;
  /** ONT ID conhecido (ex.: reprovisionamento) se ont add falhar por duplicata */
  fallbackOntId?: number;
  /** Apos fase 1 (ont add), monta script da fase 2 na mesma sessao SSH */
  phase2Builder?: (output: string, ontId: number | null) => string | null;
  /** Responder automaticamente a prompts y/n (undo service-port, ont delete, ont reset) */
  confirmYesNo?: boolean;
  /** Valores que nao podem aparecer em log nem no output devolvido. O socket recebe o texto real. */
  redactSecrets?: string[];
  /** Huawei: ssh (padrao) ou telnet. Parks, ZTE e 2Flex nao passam por este executor. */
  protocol?: HuaweiAccessProtocol;
}

@Injectable()
export class SshExecutorService {
  private readonly logger = new Logger(SshExecutorService.name);

  /**
   * Padrao moderno (Campestre: curve25519 / group-exchange-sha256) + SHA1 das MA5608T.
   */
  private readonly sshAlgorithms: Algorithms = {
    kex: [
      'curve25519-sha256',
      'curve25519-sha256@libssh.org',
      'ecdh-sha2-nistp256',
      'ecdh-sha2-nistp384',
      'ecdh-sha2-nistp521',
      'diffie-hellman-group-exchange-sha256',
      'diffie-hellman-group14-sha256',
      'diffie-hellman-group16-sha512',
      'diffie-hellman-group18-sha512',
      'diffie-hellman-group-exchange-sha1',
      'diffie-hellman-group14-sha1',
      'diffie-hellman-group1-sha1',
    ],
    cipher: [
      'chacha20-poly1305@openssh.com',
      'aes128-gcm@openssh.com',
      'aes256-gcm@openssh.com',
      'aes128-ctr',
      'aes192-ctr',
      'aes256-ctr',
      'aes128-cbc',
      'aes192-cbc',
      'aes256-cbc',
      '3des-cbc',
    ],
    serverHostKey: [
      'ssh-ed25519',
      'ecdsa-sha2-nistp256',
      'ecdsa-sha2-nistp384',
      'ecdsa-sha2-nistp521',
      'rsa-sha2-512',
      'rsa-sha2-256',
      'ssh-rsa',
    ],
    hmac: ['hmac-sha2-256', 'hmac-sha2-512', 'hmac-sha1'],
  };

  /**
   * Executa comandos em OLT Huawei aguardando prompts (#, >, Password:, More).
   * Nao envia senhas fora de hora — evita "Reenter times have reached the upper limit".
   */
  async executeScript(
    host: string,
    port: number,
    username: string,
    password: string,
    script: string,
    enablePasswordOrOptions?: string | SshScriptOptions,
    legacyTimeoutMs = 15000,
  ): Promise<{ success: boolean; output: string; error?: string; ontId?: number; wanRejected?: boolean; wanErrorLine?: string }> {
    const options: SshScriptOptions =
      typeof enablePasswordOrOptions === 'string'
        ? { enablePassword: enablePasswordOrOptions, timeoutMs: legacyTimeoutMs }
        : { timeoutMs: legacyTimeoutMs, ...enablePasswordOrOptions };

    const timeoutMs = options.timeoutMs ?? legacyTimeoutMs;
    const enablePass = options.enablePassword || password;
    const protocol: HuaweiAccessProtocol = options.protocol === 'telnet' ? 'telnet' : 'ssh';

    const useTerminalInit = options.terminalInit !== false;
    const saveOnComplete = options.saveOnComplete === true;

    let scriptLines = filterHuaweiScriptLines(script);

    const needConfig =
      options.needConfig ??
      (scriptLines.some((l) => l.toLowerCase().startsWith('display ont')) ||
        scriptLines.some((l) => /\bundo service-port\b/i.test(l)) ||
        scriptLines.some((l) => /\bservice-port\b/i.test(l)) ||
        scriptLines.some((l) => /\binterface gpon\b/i.test(l)));

    const phase1Count = options.phase2Builder ? scriptLines.length : 0;
    let phase2Injected = false;
    let parsedOntId: number | null = null;

    const parseScriptLines = (scriptText: string) => filterHuaweiScriptLines(scriptText);

    return new Promise((resolve) => {
      const conn = protocol === 'ssh' ? new Client() : null;
      let closeTransport = () => {
        try {
          conn?.end();
        } catch {
          /* ignore */
        }
      };
      let output = '';
      let tail = '';
      let resolved = false;
      let commandIndex = 0;
      let sentEnable = false;
      let sentConfig = false;
      let enablePassSent = false;
      let lastActionAt = 0;
      let lastDataAt = Date.now();
      let sentCrConfirm = false;
      let servicePortCrSent = 0;
      let lastCommandSentAt = 0;
      let activeStream: NodeJS.ReadWriteStream | null = null;
      let awaitingResponse = false;
      let terminalInitStep = 0;
      let terminalInitDone = !useTerminalInit;
      let sentSave = false;
      let conflictRetries = 0;
      let conflictRetryNotBefore = 0;
      let saveOutcome: { success: boolean; error?: string } | null = null;
      let sentSaveConfirm = false;
    let wanRejected = false;
    let wanErrorLine: string | undefined;

    const redact = (value: string | undefined) => {
      let out = value || '';
      for (const secret of options.redactSecrets || []) {
        out = maskPppoePassword(out, secret);
      }
      return out;
    };

      type Phase =
        | 'boot'
        | 'terminal_init'
        | 'enable'
        | 'enable_pass'
        | 'config'
        | 'commands'
        | 'quit_before_save'
        | 'saving'
        | 'done';
      let phase: Phase = 'boot';

      const finish = (success: boolean, error?: string) => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timeout);
        clearInterval(idleTimer);
        if (!success && output.trim()) {
          this.logger.warn(
            `${protocol.toUpperCase()} OLT ${host} falhou: ${redact(error) || 'erro'} — ultimos chars: ${redact(output.slice(-400)).replace(/\s+/g, ' ')}`,
          );
        }
        closeTransport();
        resolve({
          success,
          output: redact(output),
          error: error ? redact(error) : error,
          ontId: parsedOntId ?? undefined,
          wanRejected: wanRejected || undefined,
          wanErrorLine: wanErrorLine ? redact(wanErrorLine) : undefined,
        });
      };

      const saveLooksDone = () =>
        /Configuration file has been saved/i.test(output) ||
        /saved successfully/i.test(output);

      const beginSave = () => {
        if (!activeStream || resolved) {
          finish(saveOutcome?.success ?? false, saveOutcome?.error);
          return;
        }
        sentSave = true;
        phase = 'saving';
        sendLine(activeStream, 'save');
        if (timeout) clearTimeout(timeout);
        timeout = setTimeout(() => {
          finish(
            false,
            'A OLT nao confirmou o save a tempo. Aguarde a gravacao terminar e tente de novo.',
          );
        }, 180000);
      };

      /** Encerra sessao; executa save antes se configurado. save so vale em (config)#. */
      const completeSession = (success: boolean, error?: string) => {
        if (
          !success ||
          !saveOnComplete ||
          sentSave ||
          phase === 'saving' ||
          phase === 'quit_before_save' ||
          !activeStream
        ) {
          finish(success, error);
          return;
        }
        saveOutcome = { success, error };
        const prompt = tail.replace(/\r/g, '');
        if (/config-if-[^\n]*#\s*$/.test(prompt)) {
          phase = 'quit_before_save';
          sendLine(activeStream, 'quit');
          return;
        }
        if (!hasPrivilegedPrompt() && !hasUserPrompt()) {
          finish(success, error);
          return;
        }
        beginSave();
      };

      /** Timer de comandos so apos SSH ready — handshake nao consome este orcamento. */
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const armCommandTimeout = () => {
        if (timeout) return;
        timeout = setTimeout(() => {
          if (/\bdisplay version\b/i.test(script) && output.trim().length > 80) {
            finish(true);
            return;
          }
          if (isDisplayAutofindComplete(output, script)) {
            finish(true);
            return;
          }
          finish(
            false,
            'Timeout ao conectar ou executar comandos na OLT. Verifique IP, porta, protocolo (SSH ou Telnet) e conectividade.',
          );
        }, timeoutMs);
      };

      const appendOutput = (chunk: string) => {
        const clean = stripAnsiEscapes(chunk);
        if (clean.length > 0) {
          lastDataAt = Date.now();
          awaitingResponse = false;
        }
        output += clean;
        tail = (tail + clean).slice(-800);
      };

      const hasPasswordPrompt = () => /Password\s*:/i.test(tail);
      const hasMorePrompt = () => /----\s*More\s*----/i.test(tail);
      const hasCrConfirmationPrompt = () => {
        const t = tail.replace(/\r/g, '');
        if (
          sentCrConfirm &&
          (isProvisionOutputComplete() || isDisplayOutputComplete()) &&
          !/\bbundle\s*<K>|rx-cttr\s*<K>|inbound\s*<K>/i.test(t)
        ) {
          return false;
        }
        return (
          /\{\s*<cr>[^}\n]*\}\s*:/i.test(t) ||
          /\{\s*<cr>\s*\|[^}]*\}\s*:/i.test(t) ||
          /\{\s*<cr>\s*\|\s*bundle\s*<K>/i.test(t) ||
          (/\{\s*<cr>/i.test(t) && /ont-type\s*<K>/i.test(t)) ||
          (/\{\s*<cr>/i.test(t) && /priority\s*<K>/i.test(t))
        );
      };

      const getLastPromptLine = () => {
        const t = tail.replace(/\r/g, '');
        const lines = t.split('\n').map((l) => l.trimEnd()).filter((l) => l.length > 0);
        return lines[lines.length - 1] || t;
      };

      /** Prompt atual em (config)# — ignora historico config-if-gpon no buffer */
      const isAtConfigRootPrompt = () => {
        const lastLine = getLastPromptLine();
        return /\(config\)#\s*$/.test(lastLine) && !/config-if-/i.test(lastLine);
      };

      const nextScriptLine = () => scriptLines[commandIndex] || '';

      const isNativeVlanLine = (line: string) => /\bont port native-vlan\b/i.test(line);

      const isNativeVlanAlreadyConfigured = () =>
        isNativeVlanLine(lastScriptLine()) &&
        /Make configuration repeatedly/i.test(tail);

      const hasCommandError = () => {
        if (isHuaweiWanCommandLine(lastScriptLine())) return false;
        if (
          (/\bundo service-port\b/i.test(lastScriptLine()) ||
            /\bont delete\b/i.test(lastScriptLine())) &&
          (isBenignMissingServicePortFailure(tail) || isOntAbsentOnOlt(tail))
        ) {
          return false;
        }
        if (/% Unknown command/i.test(tail)) return true;
        if (/conflicts with other user operations/i.test(tail) && conflictRetries < 5) {
          return false;
        }
        // display sem service-port retorna Failure — segue para ont delete
        if (isRemoveDisplayPhase() && !phase2Injected) return false;
        // native-vlan ja aplicado em tentativa anterior
        if (isNativeVlanAlreadyConfigured()) return false;
        return (
          /Failure\s*:/i.test(tail) && !/success\s*:\s*1/i.test(tail.slice(-400))
        );
      };

      const wanOutputSlice = () => {
        const cmd = lastScriptLine();
        if (!isHuaweiWanCommandLine(cmd)) return '';
        const marker = /\btr069-server-config\b/i.test(cmd)
          ? 'ont tr069-server-config'
          : 'ont ipconfig';
        const pos = output.toLowerCase().lastIndexOf(marker);
        return pos >= 0 ? output.slice(pos) : tail;
      };

      const abortWanIfRejected = (stream?: NodeJS.ReadWriteStream | null): boolean => {
        if (resolved || wanRejected) return wanRejected;
        const line = detectHuaweiWanCommandFailure(wanOutputSlice());
        if (!line) return false;
        wanRejected = true;
        wanErrorLine = line;
        if (stream) {
          try {
            stream.write('quit\r\n');
          } catch {
            /* a sessao seguinte de remocao abre SSH novo */
          }
        }
        finish(false, line);
        return true;
      };

      const lastScriptLine = () =>
        scriptLines[Math.max(0, Math.min(commandIndex, scriptLines.length) - 1)] || '';

      const isServicePortLine = (line: string) => /\bservice-port\b/i.test(line);

      const isServicePortProvisionComplete = () => {
        if (!/\bservice-port\b/i.test(scriptLines.join('\n'))) return true;
        const idx = output.toLowerCase().lastIndexOf('service-port');
        if (idx < 0) return false;
        const tailOut = output.slice(idx, idx + 800);
        if (/Failure\s*:/i.test(tailOut)) return true;
        return (
          /Success\s*:/i.test(tailOut) ||
          (isAtConfigRootPrompt() && !hasCrConfirmationPrompt())
        );
      };
      const hasYesNoPrompt = () => {
        if (!options.confirmYesNo) return false;
        const t = tail.replace(/\r/g, '');
        return (
          /\(\s*y\/n\s*\)/i.test(t) ||
          /\[Y\/N\]/i.test(t) ||
          /Are you sure/i.test(t) ||
          /Continue\s*\?\s*$/i.test(t)
        );
      };
      const hasPrivilegedPrompt = () => {
        const t = tail.replace(/\r/g, '');
        return (
          /(?:\([^)]+\))?#\s*$/.test(t) ||
          /config-if-[^\n]*#\s*$/.test(t) ||
          /[<\[][^\]>]+[>\]]#\s*$/.test(t)
        );
      };
      const hasUserPrompt = () => />\s*$/.test(tail.replace(/\r/g, ''));
      const canSendCommands = () =>
        hasPrivilegedPrompt() || (options.needEnable === false && hasUserPrompt());
      const isProvisionOutputComplete = () =>
        /success\s*:\s*\d+/i.test(output) && /ONTID\s*:\s*\d+/i.test(output);

      const isDisplayVersionComplete = () =>
        /\bdisplay version\b/i.test(script) &&
        (/VRP\s*\(/i.test(output) ||
          /Huawei Versatile Routing Platform/i.test(output) ||
          /Product\s+Version\s*:/i.test(output) ||
          /Software\s+Version\s*:/i.test(output) ||
          /Patch\s+Version\s*:/i.test(output) ||
          (/MA\d+/i.test(output) && /(?<!display )\bVersion\b\s*:/i.test(output)));

      const isRemoveDisplayPhase = () =>
        /\bdisplay service-port\b/i.test(script) && Boolean(options.phase2Builder);

      const isDisplayServicePortReady = () => {
        if (!/display service-port/i.test(script)) return false;
        if (phase2Injected) return true;
        const indexes = parseServicePortIndexes(output);
        if (indexes.length > 0) return true;
        if (isDisplayServicePortEmpty(output)) return true;
        return (
          /Switch-Oriented Flow List/i.test(output) &&
          /\bup\b|\bdown\b/i.test(output) &&
          Date.now() - lastDataAt > 600
        );
      };

      const isDisplayOutputComplete = () =>
        isDisplayVersionComplete() ||
        isDisplayAutofindComplete(output, script) ||
        isDisplayOntBySnComplete(output, script) ||
        (/display ont optical-info/i.test(script) &&
          /Rx optical power\(dBm\)\s*:\s*-?\d/i.test(output)) ||
        isDisplayServicePortReady();

      /** Fase 2 injetada — ainda ha comandos na fila (provisionamento ou remocao) */
      const isPhase2Pending = () =>
        Boolean(options.phase2Builder) &&
        phase2Injected &&
        commandIndex < scriptLines.length;

      /** Remove em andamento — display service-port + undo/ont delete */
      const isRemovePhase2Pending = () => isRemoveDisplayPhase() && isPhase2Pending();

      /** display service-port concluido — injeta fase 2 (undo INDEX) antes de encerrar */
      const handleDisplayComplete = (): boolean => {
        if (!isDisplayOutputComplete()) return false;
        if (!options.phase2Builder || !isRemoveDisplayPhase()) return false;

        if (phase2Injected) {
          if (isRemovePhase2Pending()) {
            if (activeStream && canSendNextCommand()) {
              sendPendingCommands(activeStream);
            }
            return true;
          }
          return false;
        }

        if (commandIndex < phase1Count) return true;

        const indexes = parseServicePortIndexes(output);
        this.logger.debug(
          `SSH OLT ${host} display service-port — INDEX encontrados: ${indexes.join(', ') || 'nenhum'}`,
        );
        if (tryInjectPhase2()) {
          if (activeStream) sendPendingCommands(activeStream);
        } else if (hasCrConfirmationPrompt()) {
          return true;
        } else {
          this.logger.warn(
            `SSH OLT ${host} display service-port — fase 2 nao injetada (cmd ${commandIndex}/${phase1Count})`,
          );
        }
        return true;
      };

      const isProvisionScript = () =>
        /\bont add\b/i.test(script) && Boolean(options.phase2Builder);

      /** Fase 2 do provisionamento — so apos ONTID da OLT ou ont add falhou com fallback */
      const canInjectProvisionPhase2 = () => {
        if (!isProvisionScript()) return true;
        if (isProvisionOutputComplete()) return true;
        // SN em outra porta: o ID do formulario nao e o desta ONU.
        if (isSnAlreadyExistsOutput(output)) return false;
        return isOntAddFailureOutput(output) && options.fallbackOntId != null;
      };

      const resolveProvisionOntId = (): number | null => {
        const ontMatch = output.match(/ONTID\s*:\s*(\d+)/i);
        if (ontMatch && /success\s*:\s*1/i.test(output)) {
          return parseInt(ontMatch[1], 10);
        }

        if (isOntAddFailureOutput(output) && options.fallbackOntId != null) {
          return options.fallbackOntId;
        }
        return null;
      };

      const tryInjectPhase2 = (): boolean => {
        if (!options.phase2Builder || phase2Injected || commandIndex < phase1Count) return false;
        if (hasCrConfirmationPrompt()) return false;

        const isServicePortDisplay = /\bdisplay service-port\b/i.test(script);

        if (isProvisionScript() && !isServicePortDisplay && !canInjectProvisionPhase2()) {
          return false;
        }

        if (isProvisionScript() && !isServicePortDisplay) {
          const ontId = resolveProvisionOntId();
          if (ontId == null) {
            if (isOntAddFailureOutput(output) && options.fallbackOntId == null) {
              finish(
                false,
                'Falha no ont add — a ONU ja existe na OLT. Informe o ONT ID correto e tente novamente.',
              );
              return true;
            }
            return false;
          }
          parsedOntId = ontId;
        } else {
          const ontMatch = output.match(/ONTID\s*:\s*(\d+)/i);
          if (ontMatch) parsedOntId = parseInt(ontMatch[1], 10);
        }

        if (parsedOntId == null && !isServicePortDisplay) return false;

        const phase2Script = options.phase2Builder(output, parsedOntId);
        if (!phase2Script) return false;

        scriptLines.push(...parseScriptLines(phase2Script));
        phase2Injected = true;
        if (isServicePortDisplay) {
          this.logger.debug(
            `SSH OLT ${host} remove fase 2: ${parseScriptLines(phase2Script).join(' | ')}`,
          );
        } else {
          this.logger.debug(
            `SSH OLT ${host} provision fase 2 (ONTID ${parsedOntId}): ${redact(parseScriptLines(phase2Script).join(' | '))}`,
          );
        }
        schedulePhase2Send();
        return true;
      };

      /** service-port so em (config)# — nunca dentro de config-if-gpon */
      const canSendNextCommand = () => {
        if (hasCrConfirmationPrompt()) return false;
        const next = nextScriptLine();
        if (/\bservice-port\b/i.test(next)) {
          return isAtConfigRootPrompt();
        }
        if (canSendCommands()) return true;
        if (!isPhase2Pending()) return false;
        if (/\bquit\b/i.test(next) && /config-if-gpon/i.test(tail)) {
          return Date.now() - lastDataAt > 500;
        }
        if (/\binterface gpon\b/i.test(next) || isNativeVlanLine(next) || isHuaweiWanCommandLine(next)) {
          return (
            Date.now() - lastDataAt > 500 &&
            (hasPrivilegedPrompt() || /config-if-gpon/i.test(tail))
          );
        }
        return false;
      };

      const canSendNow = () => canSendNextCommand();

      const schedulePhase2Send = () => {
        const attempt = () => {
          if (resolved || !activeStream) return;
          if (!isPhase2Pending()) return;
          if (hasCrConfirmationPrompt()) {
            setTimeout(attempt, 250);
            return;
          }
          sendPendingCommands(activeStream);
          if (isPhase2Pending()) setTimeout(attempt, 350);
        };
        setTimeout(attempt, 350);
      };

      const sendPendingCommands = (stream: NodeJS.ReadWriteStream) => {
        if (abortWanIfRejected(stream)) return;
        if (phase !== 'commands' || awaitingResponse) return;
        if (hasCrConfirmationPrompt()) return;
        if (commandIndex >= phase1Count && options.phase2Builder && !phase2Injected) {
          if (canInjectProvisionPhase2()) {
            tryInjectPhase2();
          }
        }
        if (!canSendNow()) return;
        if (commandIndex < scriptLines.length) {
          sendNextScriptLine(stream);
        }
      };

      const tryFinishCommand = () => {
        if (phase !== 'commands') return;
        if (abortWanIfRejected(activeStream)) return;

        if (isDisplayOutputComplete()) {
          if (handleDisplayComplete()) return;
          if (isPhase2Pending()) return;
          completeSession(true);
          return;
        }

        if (commandIndex < scriptLines.length) {
          if (activeStream) sendPendingCommands(activeStream);
          return;
        }

        const isDisplayScript = /\bdisplay\s+ont\b/i.test(script);
        if (isDisplayScript) {
          if (hasCrConfirmationPrompt()) return;
          const sawCrPrompt = /\{\s*<cr>/i.test(output);
          const waitedEnough = Date.now() - lastCommandSentAt > 8000;
          if (sawCrPrompt && !sentCrConfirm && !waitedEnough) return;
        }

        const isProvisionScript = /\bont add\b/i.test(script) || phase2Injected;
        const isRemoveScript =
          phase2Injected && /\bdisplay service-port\b/i.test(script);

        if (
          /\bont add\b/i.test(script) &&
          !phase2Injected &&
          /Failure\s*:/i.test(output) &&
          !isProvisionOutputComplete() &&
          !canInjectProvisionPhase2()
        ) {
          finish(
            false,
            isSnAlreadyExistsOutput(output) ? 'O serial ja existe na OLT.' : 'Falha no ont add.',
          );
          return;
        }

        const lastCmd = lastScriptLine();
        const lastCmdAt = lastCmd ? output.toLowerCase().lastIndexOf(lastCmd.toLowerCase().slice(0, 40)) : -1;
        const recentCmdOutput = lastCmdAt >= 0 ? output.slice(lastCmdAt) : tail;
        if (
          /conflicts with other user operations/i.test(recentCmdOutput) &&
          conflictRetries < 5 &&
          activeStream &&
          lastCmd
        ) {
          if (Date.now() < conflictRetryNotBefore) return;
          conflictRetries += 1;
          conflictRetryNotBefore = Date.now() + 12000;
          const retryLine = lastCmd;
          setTimeout(() => {
            if (resolved || !activeStream) return;
            sendLine(activeStream, retryLine);
          }, 12000);
          return;
        }

        if (isProvisionScript || isRemoveScript) {
          if (hasYesNoPrompt()) return;
          if (hasCrConfirmationPrompt()) return;
          if (
            phase2Injected &&
            /Failure\s*:/i.test(recentCmdOutput) &&
            Date.now() - lastDataAt > 1500
          ) {
            if (isNativeVlanAlreadyConfigured() && activeStream) {
              sendPendingCommands(activeStream);
              return;
            }
            if (
              isRemoveScript &&
              (isBenignMissingServicePortFailure(output) || isOntAbsentOnOlt(output))
            ) {
              /* sem service-port ou ONT ja ausente: ont delete e save seguem */
            } else {
              const oltOnt = output.match(/ONTID\s*:\s*(\d+)/i)?.[1];
              const hint =
                oltOnt && parsedOntId != null && String(parsedOntId) !== oltOnt
                  ? ` OLT retornou ONTID ${oltOnt}.`
                  : '';
              finish(false, `Falha ao configurar VLAN ou service-port na OLT.${hint}`);
              return;
            }
          }
          if (!phase2Injected && options.phase2Builder && canInjectProvisionPhase2()) {
            if (tryInjectPhase2() && activeStream) {
              sendPendingCommands(activeStream);
            }
            return;
          }
          if (phase2Injected && commandIndex >= scriptLines.length) {
            if (hasCrConfirmationPrompt() || hasYesNoPrompt()) return;
            if (!isServicePortProvisionComplete()) return;
          }
          if (phase2Injected && Date.now() - lastDataAt > 2000 && hasPrivilegedPrompt()) {
            if (isRemoveScript) {
              if (commandIndex < scriptLines.length) return;
              if (hasCrConfirmationPrompt() || hasYesNoPrompt()) return;
              completeSession(true);
              return;
            }
            if (!isServicePortProvisionComplete()) return;
            completeSession(true);
            return;
          }
        }

        if (/\bdisplay ont autofind\b/i.test(script) && commandIndex >= scriptLines.length) {
          if (hasCrConfirmationPrompt()) return;
          if (isDisplayAutofindComplete(output, script)) {
            completeSession(true);
            return;
          }
          const idleMs = Date.now() - lastDataAt;
          if (idleMs > 4000 && (hasUserPrompt() || hasPrivilegedPrompt()) && output.length > 120) {
            completeSession(true);
            return;
          }
        }

        if (/\bdisplay version\b/i.test(script) && commandIndex >= scriptLines.length) {
          if (isDisplayVersionComplete()) {
            completeSession(true);
            return;
          }
          const idleMs = Date.now() - lastDataAt;
          if (idleMs > 3500 && (hasUserPrompt() || hasPrivilegedPrompt()) && output.length > 80) {
            completeSession(true);
            return;
          }
        }

        if (Date.now() - lastDataAt > 2500 && (hasPrivilegedPrompt() || hasUserPrompt())) {
          if (isPhase2Pending()) {
            if (activeStream) sendPendingCommands(activeStream);
            return;
          }
          if (options.phase2Builder && !phase2Injected && canInjectProvisionPhase2()) {
            if (tryInjectPhase2() && activeStream) {
              sendPendingCommands(activeStream);
            }
            return;
          }
          if (hasCrConfirmationPrompt() || !isServicePortProvisionComplete()) return;
          if (isDisplayVersionComplete()) {
            completeSession(true);
            return;
          }
          completeSession(true);
        }
      };

      const throttle = (fn: () => void, ms = 200) => {
        const now = Date.now();
        if (now - lastActionAt < ms) return;
        lastActionAt = now;
        fn();
      };

      const sendLine = (stream: NodeJS.WritableStream, line: string) => {
        const normalized = this.normalizeHuaweiCommandLine(line);
        const logged = redact(normalized);
        this.logger.debug(`${protocol.toUpperCase()} OLT ${host} >> ${logged === enablePass ? '[senha]' : logged}`);
        stream.write(`${normalized}\r\n`);
      };

      const canRunTerminalInitHere = () => {
        if (needConfig) return isAtConfigRootPrompt();
        const lastLine = getLastPromptLine();
        return /#\s*$/.test(lastLine) && !/config-if-/i.test(lastLine);
      };

      /** Apos config (ou # sem config): undo interactive/smart/scroll, depois script */
      const enterCommandsPhase = (stream: NodeJS.ReadWriteStream) => {
        if (
          useTerminalInit &&
          !terminalInitDone &&
          terminalInitStep < HUAWEI_TERMINAL_INIT_COMMANDS.length
        ) {
          phase = 'terminal_init';
          const initCmd = HUAWEI_TERMINAL_INIT_COMMANDS[terminalInitStep];
          terminalInitStep += 1;
          tail = '';
          awaitingResponse = true;
          sendLine(stream, initCmd);
          return;
        }
        terminalInitDone = true;
        phase = 'commands';
        sendNextScriptLine(stream);
      };

      const sendNextScriptLine = (stream: NodeJS.WritableStream) => {
        if (commandIndex >= scriptLines.length) {
          if (hasCrConfirmationPrompt() || !isServicePortProvisionComplete()) {
            return;
          }
          if (isDisplayOutputComplete()) {
            if (handleDisplayComplete()) return;
            if (isPhase2Pending()) return;
            completeSession(true);
            return;
          }
          if (isPhase2Pending()) return;
          phase = 'done';
          setTimeout(() => {
            try {
              stream.end();
            } catch {
              completeSession(true);
            }
          }, 1500);
          return;
        }
        const cmd = scriptLines[commandIndex];
        commandIndex += 1;
        lastCommandSentAt = Date.now();
        sentCrConfirm = false;
        servicePortCrSent = 0;
        awaitingResponse = true;
        sendLine(stream, cmd);
      };

      const processOutput = (stream: NodeJS.ReadWriteStream) => {
        if (phase === 'done') return;

        if (phase === 'quit_before_save') {
          if (isAtConfigRootPrompt() || (hasPrivilegedPrompt() && !/config-if-/i.test(getLastPromptLine()))) {
            beginSave();
          }
          return;
        }

        if (phase === 'saving') {
          const savePrompt = tail.replace(/\r/g, '');
          if (
            !sentSaveConfirm &&
            activeStream &&
            (/\(\s*y\/n\s*\)/i.test(savePrompt) ||
              /\[Y\/N\]/i.test(savePrompt) ||
              /Continue\s*\?\s*$/i.test(savePrompt))
          ) {
            sentSaveConfirm = true;
            sendLine(activeStream, 'y');
            return;
          }
          if (saveLooksDone()) {
            phase = 'done';
            const outcome = saveOutcome;
            setTimeout(() => finish(outcome?.success ?? true, outcome?.error), 2000);
            return;
          }
          return;
        }

        if (phase === 'terminal_init') {
          if (canRunTerminalInitHere() && hasPrivilegedPrompt()) {
            enterCommandsPhase(stream);
          }
          return;
        }

        if (hasMorePrompt()) {
          throttle(() => {
            stream.write(' ');
            tail = tail.replace(/----\s*More\s*----[\s\S]*$/i, '');
          }, 100);
          return;
        }

        if (hasYesNoPrompt() && phase === 'commands') {
          throttle(() => {
            awaitingResponse = true;
            stream.write('y\n');
            tail = '';
          }, 150);
          return;
        }

        if (hasCrConfirmationPrompt() && phase === 'commands') {
          throttle(() => {
            sentCrConfirm = true;
            awaitingResponse = true;
            stream.write('\n');
            tail = '';

            const prevCmd = lastScriptLine();
            if (isNativeVlanLine(prevCmd) || isHuaweiWanCommandLine(prevCmd)) {
              setTimeout(() => {
                if (!resolved && activeStream && phase === 'commands') {
                  sendPendingCommands(activeStream);
                }
              }, 800);
            }
            if (isServicePortLine(prevCmd)) {
              servicePortCrSent += 1;
              if (servicePortCrSent < 2) {
                setTimeout(() => {
                  if (!resolved && activeStream) {
                    sentCrConfirm = false;
                    activeStream.write('\n');
                  }
                }, 1500);
              }
            }
          }, 150);
          return;
        }

        if (
          hasPasswordPrompt() &&
          (phase === 'enable' || phase === 'enable_pass') &&
          (!enablePassSent ||
            (/Failure|Error|Wrong|incorrect|denied/i.test(tail) && enablePassSent))
        ) {
          throttle(() => {
            if (enablePassSent && /Failure|Error|Wrong|incorrect|denied/i.test(tail)) {
              finish(
                false,
                'Senha enable incorreta. Cadastre a senha enable correta na OLT.',
              );
              return;
            }
            enablePassSent = true;
            phase = 'config';
            sendLine(stream, enablePass);
            tail = '';
          }, 300);
          return;
        }

        if (phase === 'boot') {
          if (hasPasswordPrompt()) {
            phase = 'enable_pass';
            return;
          }
          if (hasPrivilegedPrompt() || (options.needEnable === false && hasUserPrompt())) {
            phase = needConfig ? 'config' : 'commands';
            if (needConfig && !sentConfig) {
              sentConfig = true;
              sendLine(stream, 'config');
              tail = '';
            } else {
              enterCommandsPhase(stream);
            }
            return;
          }
          if (options.needEnable !== false && !sentEnable && (hasUserPrompt() || options.needEnable)) {
            throttle(() => {
              sentEnable = true;
              phase = 'enable';
              sendLine(stream, 'enable');
              tail = '';
            }, 400);
          }
          return;
        }

        if (phase === 'enable') {
          if (hasPrivilegedPrompt()) {
            phase = needConfig ? 'config' : 'commands';
            enablePassSent = true;
            if (needConfig && !sentConfig) {
              sentConfig = true;
              sendLine(stream, 'config');
              tail = '';
            } else {
              enterCommandsPhase(stream);
            }
          }
          return;
        }

        if (phase === 'enable_pass' || phase === 'config') {
          if (hasPrivilegedPrompt()) {
            if (needConfig && !sentConfig) {
              sentConfig = true;
              phase = 'config';
              sendLine(stream, 'config');
              tail = '';
            } else {
              enterCommandsPhase(stream);
            }
          }
          return;
        }

        if (phase === 'commands') {
          if (abortWanIfRejected(stream)) return;
          if (hasCommandError() && Date.now() - lastDataAt > 800) {
            const errTail = tail.replace(/\s+/g, ' ').slice(-200);
            finish(false, `Comando rejeitado pela OLT: ${errTail}`);
            return;
          }
          if (
            /\bont add\b/i.test(script) &&
            isProvisionOutputComplete() &&
            options.phase2Builder &&
            !phase2Injected &&
            commandIndex >= phase1Count &&
            canInjectProvisionPhase2()
          ) {
            if (tryInjectPhase2() && activeStream) {
              sendPendingCommands(activeStream);
            }
          }
          if (isPhase2Pending() && canSendNextCommand() && !hasCrConfirmationPrompt()) {
            throttle(() => sendPendingCommands(stream), 200);
            return;
          }
          if (isDisplayOutputComplete()) {
            if (handleDisplayComplete()) return;
            if (isPhase2Pending()) return;
            completeSession(true);
            return;
          }
          if (
            commandIndex < scriptLines.length &&
            (canSendCommands() || canSendNextCommand())
          ) {
            throttle(() => sendPendingCommands(stream), 200);
          } else {
            tryFinishCommand();
          }
        }
      };

      const idleTimer = setInterval(() => {
        tryFinishCommand();
      }, 500);

      const attachShell = (
        stream: NodeJS.ReadWriteStream & { stderr?: NodeJS.EventEmitter },
      ) => {
        armCommandTimeout();
        activeStream = stream;

        stream.on('data', (data: Buffer | string) => {
          appendOutput(data.toString());
          processOutput(stream);
        });

        stream.stderr?.on('data', (data: Buffer | string) => {
          appendOutput(String(data));
          processOutput(stream);
        });

        stream.on('error', (err: Error) => {
          finish(false, err?.message || 'Conexao com a OLT caiu');
        });

        stream.on('close', () => {
          if (/Reenter times have reached the upper limit/i.test(output)) {
            finish(
              false,
              'Senha enable incorreta ou tentativas excedidas na OLT. Verifique a senha enable ou aguarde alguns minutos.',
            );
            return;
          }
          if (isPhase2Pending()) {
            finish(
              false,
              'Conexao encerrada antes de concluir os comandos da OLT (fase 2 pendente).',
            );
            return;
          }
          finish(true);
        });

        setTimeout(() => processOutput(stream), 500);
      };

      if (protocol === 'telnet') {
        void openHuaweiTelnet({
          host,
          port,
          username,
          password,
          timeoutMs: Math.max(timeoutMs, 45000),
        })
          .then(({ shell, banner }) => {
            closeTransport = () => shell.close();
            attachShell(shell);
            shell.emitLogin(banner);
          })
          .catch((err: Error) => {
            this.logger.warn(`TELNET OLT ${host}: ${err.message}`);
            finish(false, err.message || 'Falha ao conectar via Telnet na OLT');
          });
      } else if (conn) {
        conn.on('ready', () => {
          conn.shell({ term: 'vt100', cols: 512, rows: 40 }, (err, stream) => {
            if (err) {
              finish(false, `Erro ao abrir shell: ${err.message}`);
              return;
            }
            attachShell(stream);
          });
        });

        conn.on('error', (err) => {
          this.logger.warn(`SSH OLT ${host}: ${err.message}`);
          let msg = err.message;
          if (/Reenter times have reached the upper limit/i.test(msg)) {
            msg =
              'Conta SSH bloqueada na OLT (muitas tentativas). Verifique usuario/senha enable e aguarde alguns minutos.';
          }
          finish(false, msg);
        });

        conn.connect({
          host,
          port,
          username,
          password,
          readyTimeout: Math.max(timeoutMs, 45000),
          keepaliveInterval: 10000,
          keepaliveCountMax: 5,
          algorithms: this.sshAlgorithms,
        });
      }
    });
  }

  /** Fase 2 isolada — ONU ja cadastrada (native-vlan + service-port) */
  async executeProvisionPhase2Only(
    host: string,
    port: number,
    username: string,
    password: string,
    data: HuaweiProvisionData,
    ontId: number,
    enablePassword?: string,
    protocol?: HuaweiAccessProtocol,
  ): Promise<{ success: boolean; output: string; error?: string; ontId?: number; wanRejected?: boolean; wanErrorLine?: string }> {
    const script = buildProvisionPhase2FromConfig(data, ontId);
    const result = await this.executeScript(host, port, username, password, script, {
      enablePassword,
      needEnable: true,
      needConfig: true,
      timeoutMs: 180000,
      saveOnComplete: true,
      protocol,
      redactSecrets: data.pppoe_password ? [data.pppoe_password] : undefined,
    });
    return { ...result, ontId };
  }

  /** Provisionamento Huawei MA5608T/MA5800 — fase 1 (ont add) + fase 2 (vlan + service-port) */
  async executeProvision(
    host: string,
    port: number,
    username: string,
    password: string,
    data: HuaweiProvisionData,
    options?: Pick<SshScriptOptions, 'enablePassword' | 'fallbackOntId' | 'protocol'>,
  ): Promise<{ success: boolean; output: string; error?: string; ontId?: number; wanRejected?: boolean; wanErrorLine?: string }> {
    const phase1 = buildProvisionPhase1(data);
    return this.executeScript(host, port, username, password, phase1, {
      enablePassword: options?.enablePassword,
      protocol: options?.protocol,
      needEnable: true,
      needConfig: true,
      timeoutMs: 180000,
      saveOnComplete: true,
      fallbackOntId: options?.fallbackOntId,
      redactSecrets: data.pppoe_password ? [data.pppoe_password] : undefined,
      phase2Builder: (output, ontId) => {
        if (ontId == null) return null;
        return buildProvisionPhase2(data, ontId, output);
      },
    });
  }

  /** Localiza a ONU ja autorizada pelo serial (F/S/P e ONT-ID). */
  async executeDisplayOntBySn(
    host: string,
    port: number,
    username: string,
    password: string,
    serial: string,
    enablePassword?: string,
    protocol?: HuaweiAccessProtocol,
  ): Promise<{ success: boolean; output: string; error?: string }> {
    return this.executeScript(host, port, username, password, buildDisplayOntBySnCommand(serial), {
      enablePassword,
      protocol,
      needEnable: true,
      needConfig: true,
      timeoutMs: 60000,
      saveOnComplete: false,
    });
  }

  /** Remocao Huawei — display service-port INDEX + undo + ont delete */
  async executeRemove(
    host: string,
    port: number,
    username: string,
    password: string,
    data: HuaweiRemoveData,
    enablePassword?: string,
    protocol?: HuaweiAccessProtocol,
  ): Promise<{ success: boolean; output: string; error?: string }> {
    const phase1 = buildDisplayServicePortCommand(data);
    const result = await this.executeScript(host, port, username, password, phase1, {
      enablePassword,
      protocol,
      needEnable: true,
      needConfig: true,
      timeoutMs: 120000,
      saveOnComplete: true,
      confirmYesNo: true,
      phase2Builder: (output) => buildRemovePhase2Script(data, output),
    });

    return result;
  }

  /** Reinicio Huawei — interface gpon + ont reset (nao altera provisionamento, sem save) */
  async executeReset(
    host: string,
    port: number,
    username: string,
    password: string,
    data: HuaweiResetData,
    enablePassword?: string,
    protocol?: HuaweiAccessProtocol,
  ): Promise<{ success: boolean; output: string; error?: string }> {
    const script = buildResetScript(data);
    return this.executeScript(host, port, username, password, script, {
      enablePassword,
      protocol,
      needEnable: true,
      needConfig: true,
      timeoutMs: 90000,
      saveOnComplete: false,
      confirmYesNo: true,
    });
  }

  /** Corrige linhas undo service-port mal formatadas e adiciona keyword port no fallback */
  private normalizeHuaweiCommandLine(line: string): string {
    let cmd = line.trim();
    if (!/\bundo service-port\b/i.test(cmd)) return cmd;

    cmd = cmd.replace(
      /\bundo service-port\s+(0\/\d+\/\d+)ont(\d+)\b/i,
      'undo service-port port $1 ont $2',
    );
    cmd = cmd.replace(
      /\bundo service-port\s+(0\/\d+\/\d+)\s+ont(\d+)\b/i,
      'undo service-port port $1 ont $2',
    );
    if (/^undo service-port\s+0\/\d+\/\d+\s+ont\s+\d+$/i.test(cmd)) {
      cmd = cmd.replace(/^undo service-port\s+/i, 'undo service-port port ');
    }
    return cmd.replace(/\s+/g, ' ').trim();
  }
}
