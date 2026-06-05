# Provix — Dependências e ambiente para rodar o projeto

**Gerado em:** 03/06/2026  
**Caminho do projeto:** `/var/www/html/provix`  
**Documentação relacionada:** `migracao-notebook-para-desktop.md`, `modulo-01.md` … `modulo-10.md`

---

## 1. Resumo executivo

| Tecnologia | Necessária? | Observação |
|------------|-------------|------------|
| **Java (JDK/JRE)** | **Não** | Não há `pom.xml`, `build.gradle` nem código Java no repositório |
| **Node.js** | **Sim — 22.x LTS** | Backend, frontend e scripts de migration |
| **npm** | **Sim** | Instala pacotes em cada app (`apps/backend`, `apps/frontend`) |
| **MariaDB / MySQL** | **Sim — 11.x** | Banco central `provix_core` + schemas `provix_isp_{slug}` |
| **TypeScript** | Sim (via npm) | Compilação NestJS e Next.js |
| **PM2** | Opcional | Produção no servidor; em dev use `start:dev` e `dev` |
| **Apache2** | Produção | Proxy no servidor `45.169.83.155` |
| **Bibliotecas Linux (GTK/NSS)** | Recomendado | Geração de PDF (Puppeteer + Chromium) no Linux |

O Provix é um **monorepo manual** (sem npm workspaces ativos na raiz): cada app tem seu próprio `package.json` e `node_modules`.

---

## 2. Estrutura completa do repositório

```
provix/
├── modulos/                          # Documentação dos módulos + este arquivo
├── apps/
│   ├── backend/                      # NestJS 10 — API porta 3001
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── auth/                 # JWT, login super-admin e provedor
│   │   │   ├── users/                # Usuários SaaS (core)
│   │   │   ├── providers/            # Provedores SaaS
│   │   │   ├── database/             # Criação de schemas ISP
│   │   │   ├── common/decorators/    # @ProviderSlug()
│   │   │   ├── saas/
│   │   │   │   ├── company/          # Dados da empresa (ISP)
│   │   │   │   └── saas-invoices/    # Faturas SaaS
│   │   │   └── isp/
│   │   │       ├── clients/
│   │   │       ├── contracts/
│   │   │       ├── contract-models/  # PDF (puppeteer-core)
│   │   │       ├── invoices/
│   │   │       ├── isp-stats/
│   │   │       ├── service-plans/
│   │   │       ├── service-orders/
│   │   │       ├── pops/
│   │   │       ├── nas/              # Mikrotik (node-routeros)
│   │   │       ├── gateways/         # Efí PIX/Boleto
│   │   │       └── users/            # Usuários ISP (módulo 10)
│   │   ├── scripts/
│   │   │   ├── migrate-module-9-1.js
│   │   │   └── migrate-module-10.js
│   │   ├── dist/                     # Build Nest (gerado)
│   │   ├── .env                      # Não versionar
│   │   └── package.json
│   └── frontend/                     # Next.js 14 — UI porta 3000
│       ├── src/
│       │   ├── app/                  # Rotas App Router
│       │   ├── components/
│       │   ├── hooks/
│       │   ├── lib/                  # Clients API (axios)
│       │   ├── types/
│       │   └── middleware.ts
│       ├── .next/                    # Build/cache Next (gerado)
│       ├── .env.local                # Não versionar
│       └── package.json
├── package.json                      # Apenas scripts (sem dependências)
├── package-lock.json                 # Legado com workspaces — ver § 4
├── node_modules/                     # Legado da raiz — não usar para instalar
├── provix-*.tar.gz                   # Pacotes de deploy por módulo
└── .gitignore
```

### Pastas ausentes no ambiente local (criar para funcionalidade completa)

| Pasta | Uso |
|-------|-----|
| `/var/www/provix/uploads` | Logos e arquivos estáticos (`ServeStaticModule` em `app.module.ts`) |
| `/var/www/provix/certs` | Certificados `.p12` do gateway Efí (produção) |

No código, uploads apontam para `join('/var/www/provix', 'uploads')` — em dev local pode ser necessário criar essa pasta ou ajustar temporariamente.

---

## 3. Java — não utilizado

Após varredura do projeto:

- Nenhum arquivo `.java`, `pom.xml`, `build.gradle` ou `settings.gradle`
- Stack 100% **TypeScript/JavaScript** (Node.js)
- Referências a “Java” em `node_modules` são de bibliotecas de terceiros (ex.: documentação do `libphonenumber-js`), não do Provix

**Conclusão:** não instale JDK/JRE para rodar este projeto.

---

## 4. Node.js e npm

### Versões recomendadas

| Ferramenta | Versão |
|------------|--------|
| Node.js | **22.x LTS** (servidor de produção usa 22) |
| npm | Vem com o Node (testado: 10.9.x com Node 22.22.0) |

### Onde instalar dependências

| Local | Comando | Motivo |
|-------|---------|--------|
| `apps/backend/` | `npm install --legacy-peer-deps` | Conflito `@nestjs/serve-static@5` vs Nest 10 |
| `apps/frontend/` | `npm install` | Next.js + React |
| **Raiz** | **Não instalar** | `package.json` da raiz não declara dependências; `node_modules/` na raiz é legado |

> O `package-lock.json` na raiz ainda referencia `workspaces: ["apps/*"]`, mas o `package.json` da raiz **não** define workspaces. Instale sempre **dentro de cada app**.

### Pacote extra obrigatório para gateway Efí

O código em `efi.service.ts` faz `require('sdk-typescript-apis-efi')`. Esse pacote **não estava** no `package.json` original; foi adicionado na instalação:

```bash
cd apps/backend
npm install sdk-typescript-apis-efi --legacy-peer-deps
```

---

## 5. Dependências npm — Backend (`apps/backend/package.json`)

### Produção

| Pacote | Função no Provix |
|--------|------------------|
| `@nestjs/common`, `@nestjs/core`, `@nestjs/config` | Framework API |
| `@nestjs/jwt`, `@nestjs/passport`, `passport`, `passport-jwt`, `passport-local` | Autenticação JWT |
| `@nestjs/typeorm`, `typeorm`, `mysql2` | ORM + driver MariaDB (`provix_core`) |
| `@nestjs/platform-express`, `multer` | HTTP + upload de arquivos |
| `@nestjs/serve-static` | Servir `/uploads` (peer: usar `--legacy-peer-deps`) |
| `@nestjs/mapped-types` | DTOs parciais |
| `bcrypt` | Hash de senhas |
| `class-validator`, `class-transformer` | Validação de DTOs |
| `uuid` | IDs em tabelas ISP (raw SQL) |
| `node-routeros` | Integração Mikrotik (módulo rede) |
| `puppeteer-core`, `@sparticuz/chromium` | PDF de contratos (módulo 7) |
| `sdk-typescript-apis-efi` | Gateway Efí PIX/Boleto (módulo 9.1) |
| `reflect-metadata`, `rxjs` | Requisitos Nest/TypeORM |

### Desenvolvimento

| Pacote | Função |
|--------|--------|
| `@nestjs/cli` | `nest build`, `nest start` |
| `typescript` | Compilação |
| `@types/bcrypt`, `@types/express`, `@types/multer`, `@types/node`, `@types/passport-jwt`, `@types/passport-local`, `@types/uuid` | Tipos TypeScript |

### Scripts npm (backend)

| Script | Comando |
|--------|---------|
| `npm run build` | `nest build` → gera `dist/` |
| `npm run start:dev` | Hot reload |
| `npm run start:prod` | `node dist/main` |
| `npm run start` | `nest start` |

---

## 6. Dependências npm — Frontend (`apps/frontend/package.json`)

### Produção

| Pacote | Função |
|--------|--------|
| `next@14.2.15` | Framework SSR/SSG |
| `react`, `react-dom@18` | UI |
| `axios` | Chamadas à API |
| `next-themes` | Tema claro/escuro |
| `lucide-react` | Ícones |
| `clsx`, `tailwind-merge`, `class-variance-authority` | Utilitários CSS |
| `tailwindcss-animate` | Animações Tailwind |
| `@radix-ui/react-*` | Componentes acessíveis (avatar, dropdown, label, etc.) |

### Desenvolvimento

| Pacote | Função |
|--------|--------|
| `typescript` | Tipagem |
| `@types/node`, `@types/react`, `@types/react-dom` | Tipos |
| `tailwindcss`, `postcss`, `autoprefixer` | Estilos |

### Scripts npm (frontend)

| Script | Comando |
|--------|---------|
| `npm run dev` | `next dev` — desenvolvimento |
| `npm run build` | `next build` — requer rede para Google Fonts (`next/font`) |
| `npm run start` | `next start -p 3000` |

### Build do frontend e Google Fonts

`src/app/layout.tsx` usa `next/font/google` (fonte **Inter**). O `npm run build` baixa CSS de `fonts.googleapis.com`. Sem internet no momento do build, o build falha com erro `Failed to fetch Inter from Google Fonts`. Em dev (`npm run dev`) isso costuma funcionar com cache ou rede disponível.

---

## 7. Software de sistema (além de Node)

### Obrigatório para rodar a stack completa

| Software | Versão | Uso |
|----------|--------|-----|
| **MariaDB ou MySQL** | 11.x | `provix_core`, `provix_isp_*` |
| **Node.js** | 22.x | Runtime |
| **npm** | Com Node | Gerenciador de pacotes |

### Recomendado

| Software | Uso |
|----------|-----|
| **Git** | Controle de versão |
| **OpenSSH** | Deploy `scp`/`ssh` no servidor |
| **PM2** (`npm i -g pm2`) | Processos em produção (`provix-backend`, `provix-frontend`) |

### Linux — bibliotecas para PDF (Puppeteer)

```bash
sudo apt update
sudo apt install -y ca-certificates fonts-liberation libasound2 libatk-bridge2.0-0 \
  libatk1.0-0 libcups2 libdbus-1-3 libdrm2 libgbm1 libgtk-3-0 libnspr4 libnss3 \
  libxcomposite1 libxdamage1 libxfixes3 libxkbcommon0 libxrandr2 xdg-utils
```

---

## 8. Variáveis de ambiente

### `apps/backend/.env` (obrigatório)

```env
PORT=3001
NODE_ENV=development

DB_HOST=localhost
DB_PORT=3306
DB_USER=provix
DB_PASS=SUA_SENHA
DB_NAME=provix_core

JWT_SECRET=seu_segredo_jwt
JWT_EXPIRES_IN=8h
```

### `apps/frontend/.env.local` (obrigatório)

```env
NEXT_PUBLIC_API_URL=http://localhost:3001/api
NEXT_PUBLIC_APP_NAME=Provix
```

Reinicie o frontend após alterar `.env.local`.

---

## 9. Banco de dados e migrations

| Item | Valor |
|------|--------|
| Schema central | `provix_core` |
| Schema por provedor | `provix_isp_{slug}` |
| TypeORM `synchronize` | **false** (nunca ativar) |

Scripts Node (usam `mysql2` do backend):

| Arquivo | Função |
|---------|--------|
| `apps/backend/scripts/migrate-module-9-1.js` | Gateway Efí + colunas em faturas |
| `apps/backend/scripts/migrate-module-10.js` | `isp_users` + admin padrão |

```bash
cd apps/backend
node scripts/migrate-module-10.js   # só no banco que o .env aponta
```

---

## 10. Módulos implementados (mapa funcional)

| Módulo | Doc | Backend (principais rotas) | Frontend |
|--------|-----|---------------------------|----------|
| 01 | `modulo-01.md` | `auth`, `users`, `providers` | Login, dashboards, layouts |
| 02 | `modulo-02.md` | Provedores SaaS, schemas ISP | `/provedores` |
| 03 | `modulo-03.md` | `isp/clients`, `isp/contracts` | `/clientes`, contratos |
| 04 | `modulo-04.md` | `isp/invoices`, `saas/invoices` | Faturamento |
| 05 | `modulo-05.md` | `isp/pops`, `isp/nas` | `/rede` |
| 06 | `modulo-06.md` | `isp/service-orders`, `company` | OS, dados empresa |
| 07 | `modulo-07.md` | `isp/contract-models` + PDF | Modelos de contrato |
| 08 | `modulo-08.md` | `isp/service-plans` | Planos com promoção |
| 09.1 | `modulo-09-1.md` | `isp/gateways`, `webhooks/efi` | `/configuracoes/gateway` |
| 10 | `modulo-10.md` | `isp/users` | `/configuracoes/usuarios` |

**Pendente (documentado, não implementado):** Módulo 9.2 Asaas · 9.3 Scheduler de cobranças.

---

## 11. Conflitos e correções conhecidas

### `@nestjs/serve-static@5` vs NestJS 10

O pacote v5 declara peer dependency Nest 11. Soluções:

1. **Atual:** `npm install --legacy-peer-deps` no backend  
2. **Definitiva (opcional):** fixar `"@nestjs/serve-static": "^4.0.2"` no `package.json` e reinstalar

### `sdk-typescript-apis-efi` ausente no package.json original

Sem este pacote, rotas do gateway Efí retornam: *"SDK Efí não instalado"*. Deve constar em `dependencies` do backend.

### `node_modules` na raiz

Pasta legada (~500+ pacotes) de instalação antiga com workspaces. **Não** substitui `apps/backend/node_modules` nem `apps/frontend/node_modules`.

---

## 12. Instalação — passo a passo (executado em 03/06/2026)

Pré-requisito: Node 22 + npm no PATH.

```bash
# Backend
cd /var/www/html/provix/apps/backend
npm install --legacy-peer-deps
npm install sdk-typescript-apis-efi --legacy-peer-deps
npm run build

# Frontend
cd /var/www/html/provix/apps/frontend
npm install
# npm run build   # requer acesso a fonts.googleapis.com
```

### Rodar em desenvolvimento

```bash
# Terminal 1
cd apps/backend && npm run start:dev

# Terminal 2
cd apps/frontend && npm run dev
```

Acesso: **http://localhost:3000** (API em **http://localhost:3001/api**).

### Status da instalação nesta máquina

| Etapa | Status |
|-------|--------|
| `npm install` backend (`--legacy-peer-deps`) | OK |
| `sdk-typescript-apis-efi` no backend | OK (adicionado ao `package.json`) |
| `npm run build` backend | OK |
| `npm install` frontend | OK |
| `npm run build` frontend | Falhou por timeout em Google Fonts (rede); dependências npm OK |

---

## 13. Portas e processos

| Serviço | Porta | Comando produção |
|---------|-------|------------------|
| API NestJS | 3001 | `npm run start:prod` |
| Next.js | 3000 | `npm run start` |
| MariaDB | 3306 | Serviço do sistema |

Produção (servidor): PM2 `provix-backend` + `provix-frontend`, path `/var/www/provix/`.

---

## 14. Checklist rápido

- [ ] Node.js 22 instalado (`node -v`)
- [ ] npm disponível (`npm -v`)
- [ ] MariaDB rodando com `provix_core` (e schemas ISP se necessário)
- [ ] `apps/backend/.env` configurado
- [ ] `apps/frontend/.env.local` configurado
- [ ] `cd apps/backend && npm install --legacy-peer-deps`
- [ ] `sdk-typescript-apis-efi` presente no backend
- [ ] `cd apps/frontend && npm install`
- [ ] `npm run build` no backend
- [ ] Pastas `uploads` / `certs` conforme ambiente
- [ ] **Java:** não necessário

---

## 15. Referência de comandos

```bash
node -v && npm -v

cd apps/backend && npm install --legacy-peer-deps && npm run build && npm run start:dev
cd apps/frontend && npm install && npm run dev
```

Para detalhes de migração notebook → desktop, ver **`migracao-notebook-para-desktop.md`**.
