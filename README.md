# Provix

Sistema de gestao para provedores de internet (ISP) — multi-tenant, com painel administrativo, portal do cliente e integracoes de rede e financeiro.

**Versao:** v1.0.0-beta  
**Desenvolvido por:** [NOC Tecnologia Inteligente](https://github.com/LuizSoaresTI)

---

## Sobre o projeto

O Provix centraliza a operacao do provedor em uma unica plataforma: cadastro de clientes e contratos, assinatura eletronica, faturamento (PIX, boleto e carne), avisos de cobranca, NFCom, PPPoE com Mikrotik, OLTs Huawei, ZTE e 2Flex, ocorrencias, relatorios e central do assinante.

Cada provedor possui schema isolado no MariaDB (`provix_isp_{slug}`), com schema central `provix_core` para autenticacao e cadastro de tenants.

---

## Stack

| Camada | Tecnologia |
|--------|------------|
| Backend | NestJS 10, TypeScript |
| Frontend | Next.js 14, React 18, Tailwind CSS |
| Banco | MariaDB 11.8 (schemas por provedor) |
| Rede | Mikrotik RouterOS (PPPoE, NAT) |
| OLT | Huawei, ZTE e 2Flex, pelo olt-service |
| Servidor | Producao no app-k3s (`2.25.197.150`). Desenvolvimento no srv-dev com PM2. |

---

## Funcionalidades (v1.0.0-beta)

- **Clientes e contratos** — cadastro completo, abas financeiro, ocorrencias, documentos e historico
- **Financeiro** — Sicoob, Efi, Asaas, Lytex, Sicredi e cobranca interna (PIX, boleto e carne)
- **Assinatura de contrato** — pagina publica, geolocalizacao, desenho e certificado A1
- **Avisos** — SMS e WhatsApp, com disparo diario as 09:00
- **NFCom** — emissao pelo nfcom-service
- **Troca de plano** — calculo proporcional e atualizacao automatica no Mikrotik
- **Rede** — PPPoE, suspensao automatica por inadimplencia, acesso remoto via NAT
- **OLT / FTTH** — provisionamento, sinal optico e monitoramento de ONU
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
├── olt-service/          # OLTs Huawei, ZTE e 2Flex (porta 5000)
├── nfcom-service/        # NFCom (porta 5001)
├── infra/                # Configuracao de infraestrutura
├── modulos/              # Notas locais de cada modulo (nao vao ao Git)
├── deploy.sh             # Deploy do PM2 no srv-dev. A producao usa imagens no app-k3s.
├── CONTEXTO.md           # Arquitetura e deploy
├── REGRAS.md             # Regras do projeto
└── MANUAL-DESENVOLVEDOR.md
```

---

## Requisitos

- Node.js 20
- MariaDB 11.8 na producao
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

Os scripts ficam em `apps/backend/scripts/migrations/` e vao da **v001** a **v111**. A v004, de junho de 2026, nao e a ultima.

As mais recentes na main:

| Versao | Descricao |
|--------|-----------|
| v102–v107 | Assinatura de contrato, foto, geolocalizacao, desenho e certificado A1 |
| v109 | Endereco da manutencao de rede |
| v110–v111 | Monitoramento de OLT, placas e PONs |

A aplicacao roda pelo painel Super Admin, em Migrations, e comeca pelo provedor bflink.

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

- [`CONTEXTO.md`](./CONTEXTO.md) — arquitetura e deploy no app-k3s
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
