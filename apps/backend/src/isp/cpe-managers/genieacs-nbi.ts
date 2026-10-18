import { BadRequestException } from '@nestjs/common';

export function genieacsBase(raw: string) {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new BadRequestException('URL do GenieACS invalida');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException('A URL do GenieACS precisa usar HTTP ou HTTPS');
  }
  if (parsed.username || parsed.password) {
    throw new BadRequestException('Informe o token no campo proprio, nao na URL');
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

export async function genieacsRequest(
  base: string,
  token: string | null,
  pathAndQuery: string,
  init: { method?: string; body?: string; timeoutMs?: number } = {},
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 8000);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (init.body) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${base}${pathAndQuery}`, {
      method: init.method || 'GET',
      headers,
      body: init.body,
      signal: controller.signal,
      redirect: 'manual',
    });
    const text = await response.text();
    return { status: response.status, text };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new BadRequestException('O GenieACS nao respondeu a tempo');
    }
    throw new BadRequestException('Nao foi possivel conectar no GenieACS');
  } finally {
    clearTimeout(timer);
  }
}
