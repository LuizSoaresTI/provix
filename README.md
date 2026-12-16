# Provix

Sistema de gestao para provedores de internet (ISP) — multi-tenant, com painel administrativo, portal do cliente e integracoes de rede e financeiro.

**Versao:** v1.0.0-beta  
**Desenvolvido por:** [NOC Tecnologia Inteligente](https://github.com/LuizSoaresTI)

---

## Sobre o projeto

O Provix centraliza a operacao do provedor em uma unica plataforma: cadastro de clientes e contratos, faturamento (PIX, boleto e carne), integracao PPPoE com Mikrotik, provisionamento GPON em OLT Huawei, ocorrencias, relatorios e central do assinante.

Cada provedor possui schema isolado no MariaDB (`provix_isp_{slug}`), com schema central `provix_core` para autenticacao e cadastro de tenants.

---

## Stack

| Camada | Tecnologia |
|--------|------------|
| Backend | NestJS 10, TypeScript |
| Frontend | Next.js 14, React 18, Tailwind CSS |
| Banco | MariaDB (schemas por provedor) |
| Rede | Mikrotik RouterOS (PPPoE, NAT) |
| OLT | Huawei GPON via SSH |
| Servidor | Producao no app-k3s (`2.25.197.150`). Desenvolvimento no srv-dev com PM2. |

---

## Funcionalidades (v1.0.0-beta)

- **Clientes e contratos** — cadastro completo, abas financeiro, ocorrencias, documentos e historico
- **Financeiro** — gateways Efi, Asaas e Cobranca Interna (PIX EMV, boleto hibrido, carne proporcional)
- **Troca de plano** — calculo proporcional e atualizacao automatica no Mikrotik
- **Rede** — PPPoE, suspensao automatica por inadimplencia (scheduler 09h), acesso remoto via NAT
- **OLT / FTTH** — provisionamento ONU, templates dinamicos, ONUs autorizadas
- **Ocorrencias e OS** — atendimento remoto e presencial
- **Relatorios** — exportacao PDF e Excel (financeiro, contratos, atendimento, tecnico, FTTH)
- **Central do Cliente** — portal em `/{slug}/central/` (faturas, chamados, contratos)
- **Pesquisa global** — busca em tempo real na sidebar (nome, contrato, telefone, login PPPoE)
- **Super Admin** — gestao de provedores, migrations versionadas, manual do desenvolvedor
- **Configuracoes** — planos, gateway, usuarios, empresa, OLTs, manual de operacao
- **Changelog** — historico de versoes no cabecalho do painel

---

## Estrutura do repositorio

```
provix/
├── apps/
│   ├── backend/          # API NestJS (porta 3001)
│   └── frontend/         # App Next.js (porta 3000)
├── apps/backend/scripts/ # Migrations e scripts de banco
├── infra/apache/         # Configuracao Apache
├── modulos/              # Documentacao de cada modulo implementado
├── icones/               # Icones do projeto
├── deploy.sh             # Deploy do PM2 no srv-dev. A producao usa imagens no app-k3s.
├── CONTEXTO.md           # Arquitetura e deploy
├── REGRAS.md             # Regras do projeto
└── MANUAL-DESENVOLVEDOR.md
```

---

## Requisitos

- Node.js 18+
- MariaDB 10.6+
- npm com `--legacy-peer-deps` no backend

---

## Instalacao (desenvolvimento)

```bash
git clone git@github.com:LuizSoaresTI/provix.git
cd provix

# Backend
cd apps/backend
cp .env.example .env
# Editar .env com credenciais do MariaDB e JWT_SECRET
npm install --legacy-peer-deps
npm run build
npm run start:dev

# Frontend (outro terminal)
cd apps/frontend
# Criar .env.local com NEXT_PUBLIC_API_URL apontando para a API
npm install --legacy-peer-deps
npm run dev
```

### Variaveis de ambiente

**Backend** (`apps/backend/.env`) — ver `apps/backend/.env.example`

**Frontend** (`apps/frontend/.env.local`) — copie de `apps/frontend/.env.example`:

```env
# CRITICO: sempre HTTPS com dominio oficial — nunca IP nem HTTP
NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api
```

> Nunca commitar arquivos `.env` ou `.env.local`.

---

## Migrations

Scripts versionados em `apps/backend/scripts/migrations/`:

| Versao | Descricao |
|--------|-----------|
| v001 | Schema base |
| v002 | Modulo OLT |
| v003 | Modulo relatorios |
| v004 | Atualizacoes jun/2026 |

Aplicacao via painel Super Admin → Migrations ou scripts em `apps/backend/scripts/`.

---

## Deploy

Repositorio: https://github.com/LuizSoaresTI/provix/tree/main

No srv-dev, `./deploy.sh` atualiza o PM2 local. A producao e o app-k3s (`2.25.197.150`, codigo em `/root/provix`, namespace `provix-test`). O procedimento esta em [`CONTEXTO.md`](./CONTEXTO.md).

---

## Perfis de usuario

| Perfil | Acesso |
|--------|--------|
| Super Admin | Gestao de provedores e migrations |
| Admin | Acesso total ao provedor |
| Operador | Operacao do dia a dia |
| Tecnico | Rede, OLT, ocorrencias |
| Financeiro | Faturamento e cobranca |

---

## Documentacao

- [`CONTEXTO.md`](./CONTEXTO.md) — arquitetura, deploy e Apache
- [`REGRAS.md`](./REGRAS.md) — regras de desenvolvimento
- [`MANUAL-DESENVOLVEDOR.md`](./MANUAL-DESENVOLVEDOR.md) — manual tecnico completo
- [`modulos/`](./modulos/) — historico de implementacao por modulo

---

## Identidade visual

- Vermelho principal: `#DC2626`
- Hover laranja: `#F97316`
- Sidebar / topbar: `#0a0a0a`
- Tema escuro por padrao

---

## Licenca

Projeto proprietario — NOC Tecnologia Inteligente. Todos os direitos reservados.
