# Correcao — login provider 401 no app-k3s apos cutover DNS

data=2026-09-22
contexto=Apos LE + NEXT_PUBLIC_API_URL no dominio, login provedor retornava 401 Credenciais invalidas.

## Diagnostico

1. API no dominio OK (`/api/health` 200); JWT_SECRET app-k3s = VPS-APP (sha256 igual).
2. Hashes `password_hash` de isp_users na replica (MaxScale) = producao VPS-BANCO.
3. `access_logs` em `provix_isp_superget`: Luiz Soares `login_ok` 00:35 UTC e `login_failed` 09:41 UTC (senha nao bateu nessa tentativa).
4. Mesmo e-mail `luizsoaresti01@gmail.com` existe em **hi-digital** e **superget** com **hashes de senha diferentes**.
5. Bug: `loginProvider` engolia qualquer erro no `catch {}` vazio — falha apos senha valida virava 401 generico.

## Correcao

- `apps/backend/src/auth/auth.service.ts`: remover catch silencioso no caminho de senha valida; logar falha de query por provedor; normalizar `password_hash` Buffer→string.
- Imagem `provix-backend:login-fix-99eb7ec` no app-k3s; Deployment atualizado.

## Observacoes para o usuario

- Aba **Provedor** (nao Super Admin). Super Admin so `admin@provix.com.br`.
- Se o e-mail existir em mais de um ISP, a senha precisa ser a daquele provedor (a busca percorre active/trial por `created_at` DESC e aceita a primeira senha valida).
- Hard refresh no browser apos o deploy do frontend (API URL dominio).

servidores_de_producao_contatados=VPS-APP e VPS-BANCO somente leitura (fingerprint JWT / hashes)
