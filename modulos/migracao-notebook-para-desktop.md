# Provix — Migração Notebook → Desktop (ambiente de desenvolvimento)

> **Objetivo:** Montar no computador desktop tudo que é necessário para **codificar**, **instalar dependências** e **rodar build local** (backend + frontend), aproveitando mais RAM e CPU. O servidor de produção 

**Atualizado em:** 01/06/2026

---

## Por onde começar no desktop

> **Depois de extrair o projeto no computador desktop, comece pela [seção 7](#7-passo-a-passo--primeira-instalação-no-desktop).**  
> As seções 1 a 6 são leitura de apoio (contexto, cópia, Node, regras, dependências e `.env`). A instalação e o build de fato ficam na seção 7.

### Ordem recomendada

| Passo | Seção | O que fazer |
|-------|-------|-------------|
| 1 | **§ 2** | Copiar o projeto do notebook (sem `node_modules`, `.next`, `dist`) e **extrair** no desktop |
| 2 | **§ 3** | Instalar **Node.js 22** no desktop (obrigatório antes do § 7) |
| 3 | **§ 6** | Copiar ou criar `apps/backend/.env` e `apps/frontend/.env.local` |
| 4 | **§ 7** | **← COMECE AQUI após extrair** — `npm install`, `npm run build`, rodar dev |
| 5 | § 10 | Conferir o checklist pós-migração |

Se algo falhar no `npm install` ou no build, volte às **§ 5** (dependências / `--legacy-peer-deps`) e **§ 11** (problemas comuns).

### Índice do documento

1. [Visão geral do projeto](#1-visão-geral-do-projeto)  
2. [O que copiar do notebook](#2-o-que-copiar-do-notebook-para-o-desktop)  
3. [Software de sistema](#3-software-de-sistema-instalar-no-desktop)  
4. [Regras do projeto](#4-regras-importantes-do-projeto-não-quebrar)  
5. [Dependências npm](#5-dependências-npm-o-que-o-projeto-instala)  
6. [Variáveis de ambiente](#6-variáveis-de-ambiente)  
7. **[Primeira instalação no desktop](#7-passo-a-passo--primeira-instalação-no-desktop)** ← principal após extrair  
8. [Scripts de migration](#8-scripts-de-migration-banco)  
9. [Build e deploy no servidor](#9-build-local--deploy-no-servidor-fluxo-completo)  
10. [Checklist pós-migração](#10-checklist-pós-migração)  
11. [Problemas comuns](#11-problemas-comuns)  
12. [Referência rápida](#12-referência-rápida--comandos)  
13. [Produção](#13-contatos-e-paths-de-produção)

---

## 1. Visão geral do projeto

| Item | Valor |
|------|--------|
| Nome | Provix — SaaS multi-tenant para provedores de internet |
| Stack | NestJS 10 (API) + Next.js 14 (UI) + MariaDB 11.8 |
| Repositório local (espelho) | `/var/www/html/provix` no notebook; no desktop escolha um path fixo, ex.: `~/projetos/provix` ou `C:\projetos\provix` |
| Servidor produção | Debian 13 · `45.169.83.155` · Node 22 · PM2 · Apache2 |
| Path no servidor | `/var/www/provix/` |
| Portas | Backend `3001` · Frontend `3000` |
| Banco central | Schema `provix_core` |
| Banco por provedor | Schema `provix_isp_{slug}` (ex.: `provix_isp_bflink`) |

### Estrutura de pastas

```
provix/
├── modulos/                    ← documentação de cada módulo (LEIA antes de codar)
│   ├── modulo-01.md … modulo-10.md
│   └── migracao-notebook-para-desktop.md  ← este arquivo
├── apps/
│   ├── backend/                ← NestJS (porta 3001)
│   │   ├── src/
│   │   ├── scripts/            ← migrations SQL (migrate-module-*.js)
│   │   ├── .env                ← NÃO versionar — copiar manualmente
│   │   └── package.json
│   └── frontend/               ← Next.js 14 (porta 3000)
│       ├── src/
│       ├── .env.local          ← NÃO versionar — copiar manualmente
│       └── package.json
├── package.json                ← scripts auxiliares (sem workspaces)
├── uploads/                    ← logos (produção: /var/www/provix/uploads)
└── certs/                      ← certificados .p12 Efí (produção: /var/www/provix/certs)
```

### Módulos já implementados (índice)

| Módulo | Arquivo | Conteúdo resumido |
|--------|---------|-------------------|
| 01 | `modulo-01.md` | Base Nest + Next + JWT |
| 02 | `modulo-02.md` | Provedores SaaS + criação de schema ISP |
| 03 | `modulo-03.md` | Clientes e contratos |
| 04 | `modulo-04.md` | Faturas ISP + SaaS |
| 05 | `modulo-05.md` | Rede POP/NAS/Mikrotik |
| 06 | `modulo-06.md` | Cadastro unificado + OS |
| 07 | `modulo-07.md` | Contrato PDF |
| 08 | `modulo-08.md` | Planos com promoção |
| 09.1 | `modulo-09-1.md` | Gateway Efí PIX/Boleto |
| 10 | `modulo-10.md` | Usuários e permissões |

**Próximos (ainda não feitos):** Módulo 9.2 Asaas · Módulo 9.3 Scheduler de cobranças.

---

## 2. O que copiar do notebook para o desktop

### Copiar (código-fonte e docs)

- Toda a pasta do projeto **exceto** o que está na lista “não copiar” abaixo.
- Obrigatório: `apps/backend/src`, `apps/frontend/src`, `modulos/`, `apps/*/package.json`, configs (`tsconfig`, `nest-cli.json`, `tailwind.config.ts`, `next.config.js`, etc.).
- Arquivos de ambiente (se existirem no notebook):
  - `apps/backend/.env`
  - `apps/frontend/.env.local`

### Não copiar (reinstalar no desktop)

| Pasta/arquivo | Motivo |
|---------------|--------|
| `node_modules/` (raiz, backend, frontend) | Pesado, específico da máquina/OS — rodar `npm install` de novo |
| `apps/backend/dist/` | Gerado pelo `npm run build` |
| `apps/frontend/.next/` | Cache do Next — gerado no build/dev |
| `*.log` | Lixo de execução |

### Formas de transferência

**Opção A — arquivo compactado (recomendado)**

No notebook:

```bash
cd /var/www/html/provix   # ou o path onde está o projeto

tar -czf provix-desktop.tar.gz \
  --exclude=node_modules \
  --exclude=apps/backend/node_modules \
  --exclude=apps/frontend/node_modules \
  --exclude=apps/backend/dist \
  --exclude=apps/frontend/.next \
  --exclude='*.log' \
  .
```

Copie `provix-desktop.tar.gz` para o desktop (pendrive, SCP, rsync, cloud) e extraia:

```bash
mkdir -p ~/projetos/provix
cd ~/projetos/provix
tar -xzf /caminho/para/provix-desktop.tar.gz
```

**Após extrair** → siga a **[seção 7](#7-passo-a-passo--primeira-instalação-no-desktop)** (instalação e build). Antes disso, instale o Node 22 (**§ 3**) e configure os arquivos `.env` (**§ 6**).

**Opção B — Git**

Se o projeto estiver em um repositório Git, no desktop: `git clone` + copiar `.env` e `.env.local` à parte (nunca commitar senhas).

**Opção C — rsync pela rede**

```bash
rsync -avz --progress \
  --exclude node_modules \
  --exclude apps/backend/node_modules \
  --exclude apps/frontend/node_modules \
  --exclude apps/backend/dist \
  --exclude apps/frontend/.next \
  usuario@IP_DO_NOTEBOOK:/var/www/html/provix/ \
  ~/projetos/provix/
```

---

## 3. Software de sistema (instalar no desktop)

### Obrigatório

| Software | Versão recomendada | Para quê |
|----------|-------------------|----------|
| **Node.js** | **22.x LTS** (igual ao servidor) | Backend, frontend, scripts de migration |
| **npm** | Vem com o Node | Instalar pacotes e build |
| **Git** | Qualquer recente | Controle de versão (opcional mas útil) |

Instalar Node 22 com **nvm** (Linux/macOS):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
# reinicie o terminal
nvm install 22
nvm use 22
node -v   # deve mostrar v22.x
npm -v
```

No **Windows**, use o instalador LTS em https://nodejs.org/ (22.x) ou nvm-windows.

### Recomendado para desenvolvimento

| Software | Para quê |
|----------|----------|
| **MariaDB** ou **MySQL** 11.x | Testar API localmente (opcional se apontar `.env` para o banco do servidor) |
| **OpenSSH client** | `scp` e `ssh` para deploy no servidor |
| **Editor** | Cursor / VS Code |

### Opcional (recursos do projeto)

| Software | Para quê |
|----------|----------|
| **PM2** (`npm i -g pm2`) | Só se quiser simular produção no desktop; no dia a dia use `npm run start:dev` e `npm run dev` |
| **sdk-typescript-apis-efi** | Já via npm no backend quando usar gateway Efí (ver seção 5) |

### Dependências Linux para PDF (Puppeteer)

O Módulo 7 usa `puppeteer-core` + `@sparticuz/chromium`. No desktop Linux, se a geração de PDF falhar, instale bibliotecas comuns:

```bash
# Debian/Ubuntu
sudo apt update
sudo apt install -y ca-certificates fonts-liberation libasound2 libatk-bridge2.0-0 \
  libatk1.0-0 libcups2 libdbus-1-3 libdrm2 libgbm1 libgtk-3-0 libnspr4 libnss3 \
  libxcomposite1 libxdamage1 libxfixes3 libxkbcommon0 libxrandr2 xdg-utils
```

No Windows/macOS o Chromium empacotado costuma funcionar sem passos extras.

---

## 4. Regras importantes do projeto (não quebrar)

1. **Nunca** `synchronize: true` no TypeORM.
2. **Nunca** `DROP TABLE`, `DROP DATABASE`, `DROP SCHEMA`.
3. Migrations: `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`.
4. Dados ISP: queries **raw** com `DataSource` — não criar entities TypeORM para tabelas `provix_isp_*`.
5. **`providerSlug` sempre do JWT** — decorator `@ProviderSlug()`.
6. Soft delete em clientes/usuários — `active = 0`, não `DELETE FROM`.
7. **Não usar `workspaces`** no `package.json` da raiz (cada app tem seu próprio `node_modules`).
8. Deploy produção: build no desktop **ou** no servidor; após alterações, enviar arquivos alterados com `tar` + `scp` + `ssh` (senha manual).

---

## 5. Dependências npm (o que o projeto instala)

### Raiz (`/package.json`)

Não há dependências de produção — apenas scripts. **Não rode `npm install` na raiz** a menos que exista `node_modules` legado; o correto é instalar **dentro de cada app**.

### Backend (`apps/backend/package.json`)

**Produção:**

| Pacote | Uso |
|--------|-----|
| `@nestjs/*` | API NestJS 10 |
| `typeorm` + `mysql2` | Conexão MariaDB (`provix_core`) |
| `bcrypt` | Senhas |
| `passport` + `passport-jwt` | Autenticação JWT |
| `class-validator` + `class-transformer` | DTOs |
| `uuid` | IDs (clientes, etc.) |
| `multer` | Upload logo / certificado |
| `node-routeros` | Integração Mikrotik |
| `puppeteer-core` + `@sparticuz/chromium` | PDF de contratos |
| `@nestjs/serve-static` | Servir `/uploads` |

**Dev:** `@nestjs/cli`, `typescript`, `@types/*`

**Opcional (gateway Efí — não está no package.json mas o código exige):**

```bash
cd apps/backend
npm install sdk-typescript-apis-efi --legacy-peer-deps
```

### Frontend (`apps/frontend/package.json`)

**Produção:** `next@14`, `react@18`, `axios`, `lucide-react`, `next-themes`, Tailwind (`tailwindcss`, `postcss`, `autoprefixer`), componentes `@radix-ui/*`, `clsx`, `tailwind-merge`, etc.

**Dev:** `typescript`, `@types/react`, `@types/node`

### Conflito conhecido: `@nestjs/serve-static@5`

Exige Nest 11; o projeto usa Nest **10**. No `npm install` do backend use:

```bash
npm install --legacy-peer-deps
```

**Correção definitiva (recomendada no desktop):** alterar em `apps/backend/package.json`:

```json
"@nestjs/serve-static": "^4.0.2"
```

Depois: `rm -rf node_modules package-lock.json && npm install`.

---

## 6. Variáveis de ambiente

Crie estes arquivos no desktop (copie do notebook ou use os modelos abaixo).

### `apps/backend/.env`

```env
PORT=3001
NODE_ENV=development

# Banco: local OU servidor remoto
DB_HOST=localhost
DB_PORT=3306
DB_USER=provix
DB_PASS=SUA_SENHA_AQUI
DB_NAME=provix_core

JWT_SECRET=mesmo_valor_do_servidor_ou_dev_local
JWT_EXPIRES_IN=8h
```

- Para desenvolver **contra o banco do servidor**, use `DB_HOST=45.169.83.155` (se o MariaDB aceitar conexão remota e firewall liberar).
- Para desenvolver **100% local**, instale MariaDB e restaure/importe schemas `provix_core` + `provix_isp_*`.

### `apps/frontend/.env.local`

**Desenvolvimento apontando API local:**

```env
NEXT_PUBLIC_API_URL=http://localhost:3001/api
NEXT_PUBLIC_APP_NAME=Provix
```

**Desenvolvimento apontando API no servidor:**

```env
NEXT_PUBLIC_API_URL=http://45.169.83.155:3001/api
NEXT_PUBLIC_APP_NAME=Provix
```

> Após mudar `.env.local`, reinicie `npm run dev` do frontend.

### CORS

Se usar frontend em `localhost:3000` e API local, já está em `apps/backend/src/main.ts`. Se usar outro host/porta, adicione em `origin` no `main.ts`.

### Uploads no desktop

Em produção o backend usa `join('/var/www/provix', 'uploads')`. No desktop, para testes locais, pode ser necessário criar a pasta ou ajustar temporariamente o path em `app.module.ts` para um path relativo ao projeto — **só em dev**, não altere o servidor sem necessidade.

---

## 7. Passo a passo — primeira instalação no desktop

> **Esta é a seção principal no desktop.** Use-a logo depois de extrair o projeto (§ 2), com Node 22 instalado (§ 3) e os arquivos `.env` prontos (§ 6).

Execute na ordem:

```bash
# 1) Confirmar Node 22
node -v

# 2) Backend
cd ~/projetos/provix/apps/backend    # ajuste o path
npm install --legacy-peer-deps
# opcional Efí:
# npm install sdk-typescript-apis-efi --legacy-peer-deps
npm run build

# 3) Frontend
cd ../frontend
npm install
npm run build

# 4) Verificar builds
ls -la ../backend/dist/main.js
ls -la .next
```

### Rodar em modo desenvolvimento (dia a dia)

Terminal 1 — API com hot reload:

```bash
cd apps/backend
npm run start:dev
```

Terminal 2 — Next.js:

```bash
cd apps/frontend
npm run dev
```

Acesse: **http://localhost:3000** (login → dashboard).

### Rodar em modo produção local (teste)

```bash
cd apps/backend && npm run build && npm run start:prod
cd apps/frontend && npm run build && npm run start
```

---

## 8. Scripts de migration (banco)

Rodam com Node + `mysql2` (já no backend). **Só no ambiente cujo banco você quer alterar** (local ou SSH no servidor).

| Script | Função |
|--------|--------|
| `apps/backend/scripts/migrate-module-9-1.js` | Gateway Efí + colunas em `invoices` |
| `apps/backend/scripts/migrate-module-10.js` | Evolução `isp_users` + admin padrão |

Exemplo no servidor (já feito em produção):

```bash
cd /var/www/provix/apps/backend
node scripts/migrate-module-10.js
```

No desktop, só execute se o `.env` apontar para um banco que você controla.

---

## 9. Build local + deploy no servidor (fluxo completo)

No desktop você pode **buildar tudo localmente** e enviar só o necessário, ou enviar fontes e buildar no servidor.

### A) Build no desktop, deploy fontes + dist (híbrido)

```bash
cd ~/projetos/provix
# build local
cd apps/backend && npm run build && cd ../frontend && npm run build && cd ../..

tar -czf provix-deploy.tar.gz \
  apps/backend/dist \
  apps/backend/package.json \
  apps/backend/.env \
  apps/frontend/.next \
  apps/frontend/package.json \
  apps/frontend/.env.local \
  modulos/
# ou enviar só src alterados — padrão do projeto é tar de pastas específicas
```

### B) Padrão do projeto (enviar código, build no servidor)

```bash
tar -czf provix-moduloXX.tar.gz [pastas alteradas]
scp provix-moduloXX.tar.gz root@45.169.83.155:/var/www/provix/
ssh root@45.169.83.155
cd /var/www/provix && tar -xzf provix-moduloXX.tar.gz
cd apps/backend && npm install --legacy-peer-deps && npm run build
cd ../frontend && npm install && npm run build
pm2 restart provix-backend provix-frontend && pm2 save
```

**Senha SSH:** sempre digitada manualmente pelo usuário.

---

## 10. Checklist pós-migração

- [ ] Node 22 instalado (`node -v`)
- [ ] Projeto extraído/copiado sem `node_modules` antigos
- [ ] `apps/backend/.env` presente
- [ ] `apps/frontend/.env.local` presente
- [ ] `npm install --legacy-peer-deps` no backend — sem erro
- [ ] `npm install` no frontend — sem erro
- [ ] `npm run build` backend — OK
- [ ] `npm run build` frontend — OK
- [ ] `npm run start:dev` + `npm run dev` — login funciona
- [ ] `scp`/`ssh` para o servidor — OK
- [ ] Documentação em `modulos/` acessível (ler `modulo-01` … `modulo-10` antes de codar)

---

## 11. Problemas comuns

| Sintoma | Solução |
|---------|---------|
| `ERESOLVE` / `@nestjs/serve-static` | `npm install --legacy-peer-deps` ou downgrade serve-static para `^4.0.2` |
| `MODULE_NOT_FOUND` após apagar `node_modules` | Instalar de novo **dentro** de `apps/backend` e `apps/frontend`, não só na raiz |
| Build Next muito lento no notebook | Normal — no desktop deve melhorar; aumente RAM livre, use SSD |
| API não conecta ao banco | Conferir `DB_HOST`, firewall, usuário `provix` e senha no `.env` |
| Frontend 401 / CORS | `NEXT_PUBLIC_API_URL` correto; API rodando; token no login |
| PDF falha no Linux | Instalar libs do Puppeteer (seção 3) |
| SDK Efí não instalado | `npm install sdk-typescript-apis-efi` no backend |
| `hoisting` / `@types/uuid` quebrado | Não reativar `workspaces` no `package.json` raiz |

---

## 12. Referência rápida — comandos

```bash
# Instalar tudo (primeira vez)
cd apps/backend && npm install --legacy-peer-deps
cd ../frontend && npm install

# Desenvolvimento
cd apps/backend && npm run start:dev
cd apps/frontend && npm run dev

# Build produção
cd apps/backend && npm run build
cd apps/frontend && npm run build

# Migrations (cuidado: alvo = DB do .env)
cd apps/backend && node scripts/migrate-module-10.js
```

---

## 13. Contatos e paths de produção

| Recurso | Valor |
|---------|--------|
| IP servidor | `45.169.83.155` |
| SSH | `ssh root@45.169.83.155` |
| API produção | `http://45.169.83.155:3001/api` |
| Frontend produção | `http://45.169.83.155:3000` |
| PM2 processos | `provix-backend`, `provix-frontend` |
| Identidade visual | Vermelho `#DC2626`, sidebar `#0a0a0a`, tema escuro padrão |

OBS: esses dados são para depois que tudo estiver pronto e testado
---


*Provix · Guia de migração notebook → desktop · Manter este arquivo atualizado quando mudar versões de Node, dependências ou fluxo de deploy.*
