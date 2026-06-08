import { Injectable, Logger } from '@nestjs/common';
import { Client } from 'ssh2';

export interface SshScriptOptions {
  enablePassword?: string;
  /** Entrar em enable antes do script (padrao: auto-detecta prompt >) */
  needEnable?: boolean;
  /** Entrar em config antes do script */
  needConfig?: boolean;
  timeoutMs?: number;
  /** ONT ID conhecido (ex.: reprovisionamento) se ont add falhar por duplicata */
  fallbackOntId?: number;
  /** Apos fase 1 (ont add), monta script da fase 2 na mesma sessao SSH */
  phase2Builder?: (output: string, ontId: number | null) => string | null;
}

@Injectable()
export class SshExecutorService {
  private readonly logger = new Logger(SshExecutorService.name);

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
  ): Promise<{ success: boolean; output: string; error?: string; ontId?: number }> {
    const options: SshScriptOptions =
      typeof enablePasswordOrOptions === 'string'
        ? { enablePassword: enablePasswordOrOptions, timeoutMs: legacyTimeoutMs }
        : { timeoutMs: legacyTimeoutMs, ...enablePasswordOrOptions };

    const timeoutMs = options.timeoutMs ?? legacyTimeoutMs;
    const enablePass = options.enablePassword || password;

    let scriptLines = script
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .filter((l) => l.toLowerCase() !== 'enable' && l.toLowerCase() !== 'config');

    const needConfig =
      options.needConfig ?? scriptLines.some((l) => l.toLowerCase().startsWith('display ont'));

    const phase1Count = options.phase2Builder ? scriptLines.length : 0;
    let phase2Injected = false;
    let parsedOntId: number | null = options.fallbackOntId ?? null;

    const parseScriptLines = (scriptText: string) =>
      scriptText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0)
        .filter((l) => l.toLowerCase() !== 'enable' && l.toLowerCase() !== 'config');

    return new Promise((resolve) => {
      const conn = new Client();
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
      let lastCommandSentAt = 0;
      let activeStream: NodeJS.ReadWriteStream | null = null;
      let awaitingResponse = false;

      type Phase = 'boot' | 'enable' | 'enable_pass' | 'config' | 'commands' | 'done';
      let phase: Phase = 'boot';

      const finish = (success: boolean, error?: string) => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timeout);
        clearInterval(idleTimer);
        if (!success && output.trim()) {
          this.logger.warn(
            `SSH OLT ${host} falhou: ${error ?? 'erro'} — ultimos chars: ${output.slice(-400).replace(/\s+/g, ' ')}`,
          );
        }
        try {
          conn.end();
        } catch {
          /* ignore */
        }
        resolve({ success, output, error, ontId: parsedOntId ?? undefined });
      };

      const timeout = setTimeout(() => {
        if (/\bdisplay version\b/i.test(script) && output.trim().length > 80) {
          finish(true);
          return;
        }
        finish(
          false,
          'Timeout ao conectar ou executar comandos na OLT. Verifique IP, porta SSH, senha enable e conectividade.',
        );
      }, timeoutMs);

      const appendOutput = (chunk: string) => {
        if (chunk.length > 0) {
          lastDataAt = Date.now();
          awaitingResponse = false;
        }
        output += chunk;
        tail = (tail + chunk).slice(-800);
      };

      const hasPasswordPrompt = () => /Password\s*:/i.test(tail);
      const hasMorePrompt = () => /----\s*More\s*----/i.test(tail);
      const hasCrConfirmationPrompt = () => {
        if (sentCrConfirm && (isProvisionOutputComplete() || isDisplayOutputComplete())) {
          return false;
        }
        const t = tail.replace(/\r/g, '');
        return (
          /\{\s*<cr>[^}\n]*\}\s*:/i.test(t) ||
          /\{\s*<cr>\s*\|\|\s*<K>\s*\}\s*:/i.test(t) ||
          (/\{\s*<cr>/i.test(t) && /ont-type\s*<K>/i.test(t))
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
          (/MA\d+/i.test(output) && /Version/i.test(output)));

      const isDisplayOutputComplete = () =>
        isDisplayVersionComplete() ||
        /The number of GPON autofind ONT is/i.test(output) ||
        /Failure:.*automatically found ONTs do not exist/i.test(output) ||
        (/display ont autofind/i.test(script) && /Ont SN\s*:/i.test(output)) ||
        (/display ont optical-info/i.test(script) &&
          /Rx optical power\(dBm\)\s*:\s*-?\d/i.test(output));

      const tryInjectPhase2 = (): boolean => {
        if (!options.phase2Builder || phase2Injected || commandIndex < phase1Count) return false;
        if (hasCrConfirmationPrompt()) return false;

        const ontMatch = output.match(/ONTID\s*:\s*(\d+)/i);
        if (ontMatch) parsedOntId = parseInt(ontMatch[1], 10);

        if (parsedOntId == null && options.fallbackOntId != null) {
          parsedOntId = options.fallbackOntId;
        }

        const ontAddFailed =
          /\bont add\b/i.test(output) &&
          /Failure\s*:/i.test(output) &&
          !/success\s*:\s*1/i.test(output);

        if (parsedOntId == null && ontAddFailed) {
          finish(
            false,
            'Falha no ont add — a ONU pode ja existir na OLT. Informe o ONT ID correto e tente novamente.',
          );
          return true;
        }

        if (parsedOntId == null) return false;

        const phase2Script = options.phase2Builder(output, parsedOntId);
        if (!phase2Script) return false;

        scriptLines.push(...parseScriptLines(phase2Script));
        phase2Injected = true;
        this.logger.debug(
          `SSH OLT ${host} fase 2 injetada (ONTID ${parsedOntId}, +${parseScriptLines(phase2Script).length} cmds)`,
        );
        return true;
      };

      const sendPendingCommands = (stream: NodeJS.ReadWriteStream) => {
        if (phase !== 'commands' || awaitingResponse) return;
        if (!canSendCommands() || hasCrConfirmationPrompt()) return;
        if (commandIndex >= phase1Count && options.phase2Builder && !phase2Injected) {
          tryInjectPhase2();
        }
        if (commandIndex < scriptLines.length) {
          sendNextScriptLine(stream);
        }
      };

      const tryFinishCommand = () => {
        if (phase !== 'commands') return;

        if (isDisplayOutputComplete()) {
          finish(true);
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
        if (isProvisionScript) {
          if (hasCrConfirmationPrompt()) return;
          if (
            phase2Injected &&
            /Failure\s*:/i.test(output) &&
            Date.now() - lastDataAt > 1500
          ) {
            finish(false, 'Falha ao configurar VLAN ou service-port na OLT');
            return;
          }
          if (!phase2Injected && options.phase2Builder) {
            if (tryInjectPhase2() && activeStream) {
              sendPendingCommands(activeStream);
            }
            return;
          }
          if (phase2Injected && Date.now() - lastDataAt > 2000 && hasPrivilegedPrompt()) {
            finish(true);
            return;
          }
        }

        if (/\bdisplay version\b/i.test(script) && commandIndex >= scriptLines.length) {
          if (isDisplayVersionComplete()) {
            finish(true);
            return;
          }
          const idleMs = Date.now() - lastDataAt;
          if (idleMs > 3500 && (hasUserPrompt() || hasPrivilegedPrompt()) && output.length > 80) {
            finish(true);
            return;
          }
        }

        if (Date.now() - lastDataAt > 2500 && (hasPrivilegedPrompt() || hasUserPrompt())) {
          if (options.phase2Builder && !phase2Injected) {
            if (tryInjectPhase2() && activeStream) {
              sendPendingCommands(activeStream);
            }
            return;
          }
          if (isDisplayVersionComplete()) {
            finish(true);
            return;
          }
          finish(true);
        }
      };

      const throttle = (fn: () => void, ms = 200) => {
        const now = Date.now();
        if (now - lastActionAt < ms) return;
        lastActionAt = now;
        fn();
      };

      const sendLine = (stream: NodeJS.WritableStream, line: string) => {
        this.logger.debug(`SSH OLT ${host} >> ${line === enablePass ? '[senha]' : line}`);
        stream.write(`${line}\n`);
      };

      const sendNextScriptLine = (stream: NodeJS.WritableStream) => {
        if (commandIndex >= scriptLines.length) {
          if (isDisplayOutputComplete()) {
            finish(true);
            return;
          }
          phase = 'done';
          setTimeout(() => {
            try {
              stream.end();
            } catch {
              finish(true);
            }
          }, 800);
          return;
        }
        const cmd = scriptLines[commandIndex];
        commandIndex += 1;
        lastCommandSentAt = Date.now();
        sentCrConfirm = false;
        awaitingResponse = true;
        sendLine(stream, cmd);
      };

      const processOutput = (stream: NodeJS.ReadWriteStream) => {
        if (phase === 'done') return;

        if (hasMorePrompt()) {
          throttle(() => {
            stream.write(' ');
            tail = tail.replace(/----\s*More\s*----[\s\S]*$/i, '');
          }, 100);
          return;
        }

        if (hasCrConfirmationPrompt() && phase === 'commands') {
          throttle(() => {
            sentCrConfirm = true;
            awaitingResponse = true;
            stream.write('\n');
            tail = '';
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
              sendNextScriptLine(stream);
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
              sendNextScriptLine(stream);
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
              phase = 'commands';
              sendNextScriptLine(stream);
            }
          }
          return;
        }

        if (phase === 'commands') {
          if (isDisplayOutputComplete()) {
            finish(true);
            return;
          }
          if (commandIndex < scriptLines.length && canSendCommands()) {
            throttle(() => sendPendingCommands(stream), 200);
          } else {
            tryFinishCommand();
          }
        }
      };

      const idleTimer = setInterval(() => {
        tryFinishCommand();
      }, 500);

      conn.on('ready', () => {
        conn.shell({ term: 'vt100' }, (err, stream) => {
          if (err) {
            finish(false, `Erro ao abrir shell: ${err.message}`);
            return;
          }

          activeStream = stream;

          stream.on('data', (data: Buffer) => {
            appendOutput(data.toString());
            processOutput(stream);
          });

          stream.stderr.on('data', (data: Buffer) => {
            appendOutput(data.toString());
            processOutput(stream);
          });

          stream.on('close', () => {
            if (/Reenter times have reached the upper limit/i.test(output)) {
              finish(
                false,
                'Senha enable incorreta ou tentativas excedidas na OLT. Verifique a senha enable ou aguarde alguns minutos.',
              );
              return;
            }
            finish(true);
          });

          setTimeout(() => processOutput(stream), 1200);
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
        readyTimeout: timeoutMs,
        algorithms: {
          kex: [
            'diffie-hellman-group14-sha1',
            'diffie-hellman-group1-sha1',
            'diffie-hellman-group-exchange-sha1',
            'ecdh-sha2-nistp256',
          ],
          cipher: ['aes128-ctr', 'aes192-ctr', 'aes256-ctr', 'aes128-cbc', '3des-cbc'],
        },
      });
    });
  }
}
