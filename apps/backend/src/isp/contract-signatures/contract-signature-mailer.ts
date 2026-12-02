import { spawn } from 'child_process';
import { existsSync } from 'fs';

const SENDMAIL = ['/usr/sbin/sendmail', '/usr/bin/sendmail'].find((path) => existsSync(path));

export function emailDeliveryAvailable(): boolean {
  return Boolean(SENDMAIL);
}

/** Envia texto puro pelo sendmail local. Sem o binario, o chamador guarda o link mesmo assim. */
export function sendPlainEmail(input: {
  from: string;
  to: string;
  subject: string;
  text: string;
}): Promise<void> {
  if (!SENDMAIL) {
    return Promise.reject(new Error('Envio de e-mail nao esta configurado neste servidor'));
  }

  const from = input.from.replace(/[\r\n]/g, '');
  const to = input.to.replace(/[\r\n]/g, '');
  const subject = input.subject.replace(/[\r\n]/g, ' ');
  const body = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    input.text,
    '',
  ].join('\r\n');

  return new Promise((resolve, reject) => {
    const child = spawn(SENDMAIL, ['-t', '-i']);
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => reject(error));
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(stderr.trim() || `sendmail saiu com codigo ${code}`));
    });
    child.stdin.write(body);
    child.stdin.end();
  });
}
