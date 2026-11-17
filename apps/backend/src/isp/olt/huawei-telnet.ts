import { Duplex, PassThrough } from 'stream';
import * as net from 'net';

const IAC = 255;
const DONT = 254;
const DO = 253;
const WONT = 252;
const WILL = 251;
const SB = 250;
const SE = 240;
const OPT_ECHO = 1;
const OPT_SGA = 3;
const OPT_TTYPE = 24;
const OPT_NAWS = 31;

export type HuaweiAccessProtocol = 'ssh' | 'telnet';

export function huaweiAccessProtocol(value: unknown): HuaweiAccessProtocol {
  return value === 'telnet' ? 'telnet' : 'ssh';
}

export class HuaweiTelnetShell extends Duplex {
  readonly stderr = new PassThrough();
  private readonly socket: net.Socket;
  private readonly telnetFilter: TelnetFilter;

  constructor(socket: net.Socket, telnetFilter: TelnetFilter) {
    super();
    this.socket = socket;
    this.telnetFilter = telnetFilter;
  }

  bind(): void {
    this.socket.on('data', (chunk: Buffer) => {
      const text = this.telnetFilter.feed(chunk, this.socket);
      if (text) this.push(text);
    });
    this.socket.on('close', () => {
      this.push(null);
      this.emit('close');
    });
    this.socket.on('error', (err: Error) => {
      this.emit('error', err);
    });
  }

  emitLogin(text: string): void {
    if (text) this.push(text);
  }

  close(): void {
    this.socket.destroy();
  }

  _read(): void {
    /* o socket empurra os dados */
  }

  _write(
    chunk: Buffer,
    encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    this.socket.write(chunk, encoding, callback);
  }
}

class TelnetFilter {
  private pending = Buffer.alloc(0);

  feed(chunk: Buffer, socket: net.Socket): string {
    this.pending = Buffer.concat([this.pending, chunk]);
    const parsed = stripTelnet(this.pending, socket);
    this.pending = parsed.rest;
    return parsed.text;
  }
}

function writeCmd(socket: net.Socket, cmd: number, opt: number): void {
  socket.write(Buffer.from([IAC, cmd, opt]));
}

function replyNegotiation(socket: net.Socket, cmd: number, opt: number): void {
  if (cmd === WILL) {
    writeCmd(socket, opt === OPT_ECHO || opt === OPT_SGA ? DO : DONT, opt);
    return;
  }
  if (cmd === DO) {
    if (opt === OPT_SGA || opt === OPT_TTYPE) {
      writeCmd(socket, WILL, opt);
      return;
    }
    if (opt === OPT_NAWS) {
      writeCmd(socket, WILL, opt);
      socket.write(Buffer.from([IAC, SB, OPT_NAWS, 2, 0, 0, 40, IAC, SE]));
      return;
    }
    writeCmd(socket, WONT, opt);
  }
}

function replySub(socket: net.Socket, opt: number, data: Buffer): void {
  if (opt === OPT_TTYPE && data[0] === 1) {
    socket.write(
      Buffer.concat([
        Buffer.from([IAC, SB, OPT_TTYPE, 0]),
        Buffer.from('VT100'),
        Buffer.from([IAC, SE]),
      ]),
    );
  }
}

function findIacSe(buf: Buffer, from: number): number {
  for (let i = from; i < buf.length - 1; i++) {
    if (buf[i] === IAC && buf[i + 1] === SE) return i;
  }
  return -1;
}

export function stripTelnet(
  buf: Buffer,
  socket: net.Socket,
): { text: string; rest: Buffer } {
  const out: number[] = [];
  let i = 0;
  while (i < buf.length) {
    if (buf[i] !== IAC) {
      out.push(buf[i]);
      i++;
      continue;
    }
    if (i + 1 >= buf.length) break;
    const cmd = buf[i + 1];
    if (cmd === IAC) {
      out.push(IAC);
      i += 2;
      continue;
    }
    if (cmd === DO || cmd === DONT || cmd === WILL || cmd === WONT) {
      if (i + 2 >= buf.length) break;
      replyNegotiation(socket, cmd, buf[i + 2]);
      i += 3;
      continue;
    }
    if (cmd === SB) {
      if (i + 2 >= buf.length) break;
      const seAt = findIacSe(buf, i + 2);
      if (seAt < 0) break;
      replySub(socket, buf[i + 2], buf.subarray(i + 3, seAt));
      i = seAt + 2;
      continue;
    }
    i += 2;
  }
  return { text: Buffer.from(out).toString('utf8'), rest: buf.subarray(i) };
}

function isHuaweiPrompt(line: string): boolean {
  const text = line.trim();
  if (!text || text.length > 160) return false;
  if (/user\s*name|password\s*:|press any key|configuration console/i.test(text)) return false;
  if (text.includes('>>')) return false;
  return /[>#]$/.test(text);
}

function lastLine(text: string): string {
  const lines = text.replace(/\r/g, '').split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].trim()) return lines[i];
  }
  return '';
}

function telnetFailure(err: NodeJS.ErrnoException, host: string, port: number): string {
  if (err.code === 'ECONNREFUSED') {
    return `Conexao Telnet recusada em ${host}:${port}.`;
  }
  if (err.code === 'ETIMEDOUT' || err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') {
    return `Sem rota ate a OLT ${host}:${port}. Verifique IP, porta Telnet e conectividade.`;
  }
  return err.message || 'Falha ao conectar via Telnet na OLT';
}

/**
 * Abre Telnet, responde IAC e faz o login interativo da Huawei
 * (>>User name: / >>User password:) antes de devolver o shell.
 */
export function openHuaweiTelnet(params: {
  host: string;
  port: number;
  username: string;
  password: string;
  timeoutMs: number;
}): Promise<{ shell: HuaweiTelnetShell; banner: string }> {
  const { host, port, username, password, timeoutMs } = params;
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    const filter = new TelnetFilter();
    let text = '';
    let stage: 'user' | 'pass' | 'prompt' = 'user';
    let settled = false;

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(new Error(message));
    };

    const timer = setTimeout(() => {
      fail(
        stage === 'user'
          ? 'Timeout no login Telnet da OLT. A porta nao enviou o pedido de usuario.'
          : 'Timeout no login Telnet da OLT. Verifique usuario, senha e a porta Telnet.',
      );
    }, timeoutMs);

    socket.setTimeout(timeoutMs);
    socket.on('timeout', () => {
      fail('Timeout ao conectar via Telnet na OLT. Verifique IP, porta e conectividade.');
    });
    socket.on('error', (err: NodeJS.ErrnoException) => {
      fail(telnetFailure(err, host, port));
    });

    const onData = (chunk: Buffer) => {
      if (settled) return;
      text += filter.feed(chunk, socket);
      if (text.length > 16000) text = text.slice(-8000);

      if (/reenter times have reached the upper limit/i.test(text)) {
        fail('Conta Telnet bloqueada na OLT (muitas tentativas). Aguarde alguns minutos.');
        return;
      }
      if (/configuration console exit/i.test(text)) {
        fail('A OLT encerrou a sessao Telnet antes do login. Tente novamente.');
        return;
      }

      if (stage === 'user') {
        if (/press any key|press enter/i.test(text)) {
          socket.write('\r\n');
          text = '';
          return;
        }
        if (/user\s*name\s*:|login\s*:/i.test(text)) {
          stage = 'pass';
          socket.write(`${username}\r\n`);
          text = '';
        }
        return;
      }

      if (stage === 'pass') {
        if (/password\s*:/i.test(text)) {
          stage = 'prompt';
          socket.write(`${password}\r\n`);
          text = '';
        }
        return;
      }

      if (
        /username or password|password is incorrect|login failed|bad password|invalid password|authentication fail/i.test(
          text,
        ) ||
        (/user\s*name\s*:/i.test(text) && !isHuaweiPrompt(lastLine(text)))
      ) {
        fail('Usuario ou senha Telnet incorretos na OLT.');
        return;
      }

      const prompt = lastLine(text);
      if (!isHuaweiPrompt(prompt)) return;

      settled = true;
      clearTimeout(timer);
      socket.setTimeout(0);
      socket.removeListener('data', onData);
      socket.removeListener('close', failOnClose);
      socket.pause();
      const shell = new HuaweiTelnetShell(socket, filter);
      shell.bind();
      socket.resume();
      resolve({ shell, banner: `\r\n${prompt.trim()}\r\n` });
    };

    const failOnClose = () => {
      fail('A OLT fechou o Telnet antes de concluir o login.');
    };
    socket.removeAllListeners('close');
    socket.on('close', failOnClose);
    socket.on('data', onData);
  });
}
