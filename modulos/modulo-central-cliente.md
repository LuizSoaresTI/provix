# Central do Cliente

Portal separado para o cliente final do provedor acessar faturas, pagamentos, chamados e status da conexao.

## URLs

- Login: `http://45.169.83.155/{slug}/central/login`
- Dashboard: `http://45.169.83.155/{slug}/central`
- Exemplos: `/bflink/central/login`, `/superget/central/login`

## O que foi implementado

### Banco de dados
- Coluna `portal_password_hash` (bcrypt) em `contracts` de cada schema `provix_isp_{slug}`
- Script: `apps/backend/scripts/migrate-portal-password.js`

### Backend (`apps/backend/src/portal/`)
- Autenticacao JWT tipo `portal` (CPF/CNPJ + senha do contrato)
- Dashboard com cliente, plano, faturas, status de conexao (via sessao PPPoE em banco)
- Abertura e listagem de chamados (ocorrencias)
- Comprovante de pagamento
- Endpoint operador: `POST /api/isp/contracts/:id/portal-password`

### Frontend (`apps/frontend/src/app/[slug]/central/`)
- Login mobile first (max 400px)
- Layout autenticado com cabecalho preto (#111318), sidebar preto (#0a0a0a) e area de conteudo cinza (#f8f9fa)
- Dashboard: card status conexao, cards fatura/pagamento, acoes rapidas (grid 4), tabela historico
- Modais PIX, boleto (segunda via) e comprovante
- Paginas Contratos, Faturas e Chamados no mesmo layout
- Pagina Contratos: lista todos os contratos do cliente (ativos e cancelados) com login/senha PPPoE
- Sidebar vira menu inferior no mobile (max-width 768px)
- Icones Tabler (`ti-*`) via CSS
- Meu WiFi marcado como "Em breve" no menu e acoes rapidas
- Campo **Senha da Central do Cliente** na aba Servico do contrato (operador)

### Middleware
- Rotas `/{slug}/central/*` liberadas do auth admin

## Arquivos criados

**Backend**
- `apps/backend/scripts/migrate-portal-password.js`
- `apps/backend/src/portal/portal.module.ts`
- `apps/backend/src/portal/portal-auth.controller.ts`
- `apps/backend/src/portal/portal-auth.service.ts`
- `apps/backend/src/portal/portal.controller.ts`
- `apps/backend/src/portal/portal.service.ts`
- `apps/backend/src/portal/portal-jwt.strategy.ts`
- `apps/backend/src/portal/portal-jwt.guard.ts`
- `apps/backend/src/portal/portal-client.decorator.ts`

**Frontend**
- `apps/frontend/src/app/[slug]/central/layout.tsx`
- `apps/frontend/src/app/[slug]/central/login/page.tsx`
- `apps/frontend/src/app/[slug]/central/(autenticado)/layout.tsx`
- `apps/frontend/src/app/[slug]/central/(autenticado)/page.tsx`
- `apps/frontend/src/app/[slug]/central/(autenticado)/contratos/page.tsx`
- `apps/frontend/src/app/[slug]/central/(autenticado)/faturas/page.tsx`
- `apps/frontend/src/app/[slug]/central/(autenticado)/chamados/page.tsx`
- `apps/frontend/src/app/[slug]/central/(autenticado)/chamados/novo/page.tsx`
- `apps/frontend/src/components/portal/PortalHeader.tsx`
- `apps/frontend/src/components/portal/PortalSidebar.tsx`
- `apps/frontend/src/components/portal/PortalShell.tsx`
- `apps/frontend/src/components/portal/PortalContext.tsx`
- `apps/frontend/src/components/portal/PortalReceiptModal.tsx`
- `apps/frontend/src/components/portal/PortalPixModal.tsx`
- `apps/frontend/src/styles/portal.css`
- `apps/frontend/src/components/portal/PortalBoletoModal.tsx`
- `apps/frontend/src/components/portal/PortalWifiModal.tsx`
- `apps/frontend/src/components/contracts/ContractPortalPassword.tsx`
- `apps/frontend/src/lib/portal-api.ts`
- `apps/frontend/src/lib/portal-utils.ts`

## Correcao visual (Jun/2026)

- Cabecalho preto com logo do provedor, nome do cliente, CPF e avatar laranja
- Sidebar preta com itens Dashboard, Contratos, Faturas, Chamados e Meu WiFi (em breve)
- Cards de fatura com faixa colorida no topo (amarelo/verde)
- Acoes rapidas em grid 4 colunas (2x2 no mobile)
- Tabela de historico de faturas com badges de status
- Responsivo: sidebar fixa no rodape no celular

## Arquivos modificados

- `apps/backend/src/app.module.ts`
- `apps/backend/src/isp/contracts/contracts.controller.ts`
- `apps/backend/src/isp/contracts/contracts.module.ts`
- `apps/frontend/src/middleware.ts`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

## Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/portal/:slug/info` | Dados publicos do provedor (logo, contato) |
| POST | `/api/portal/:slug/auth/login` | Login do cliente |
| GET | `/api/portal/:slug/dashboard` | Dashboard autenticado |
| GET | `/api/portal/:slug/contracts` | Lista contratos do cliente |
| GET | `/api/portal/:slug/tickets` | Lista chamados |
| POST | `/api/portal/:slug/tickets` | Abrir chamado |
| GET | `/api/portal/:slug/invoices/:id/receipt` | Comprovante |
| POST | `/api/isp/contracts/:id/portal-password` | Operador define senha |

## Uso operacional

1. Rodar migration no servidor: `node scripts/migrate-portal-password.js`
2. No contrato do cliente (aba Servico), definir **Senha da Central do Cliente** (min. 6 caracteres)
3. Cliente acessa `/{slug}/central/login` com CPF/CNPJ + senha

## Atualizacao — Listagem de Contratos (Jun/2026)

### O que foi adicionado

- Endpoint `GET /api/portal/:slug/contracts` — todos os contratos do cliente autenticado
- Ordenacao: ativos primeiro, cancelados por ultimo
- Pagina `/{slug}/central/contratos` com dados completos: plano, valor, vencimento, gateway, NAS, login e senha PPPoE
- Toggle para revelar/ocultar senha PPPoE
- Item **Contratos** na sidebar da central
- Link **Ver contratos** no card de status da conexao do dashboard

### Arquivos modificados

- `apps/backend/src/portal/portal.service.ts`
- `apps/backend/src/portal/portal.controller.ts`
- `apps/frontend/src/lib/portal-api.ts`
- `apps/frontend/src/components/portal/PortalSidebar.tsx`
- `apps/frontend/src/app/[slug]/central/(autenticado)/page.tsx`

## Atualizacao — Dashboard lista contratos com faturas (Jun/2026)

### O que foi adicionado

- Dashboard retorna `contracts[]` com fatura pendente e ultimo pagamento por contrato
- Dashboard retorna `all_invoices` — faturas de todos os contratos do cliente
- Secao **Meus Contratos** no dashboard com card por contrato (ID, plano, status, PIX/boleto)
- Historico de faturas exibe coluna **Contrato**

### Arquivos modificados

- `apps/backend/src/portal/portal.service.ts`
- `apps/frontend/src/components/portal/PortalContext.tsx`
- `apps/frontend/src/app/[slug]/central/(autenticado)/page.tsx`
- `apps/frontend/src/app/[slug]/central/(autenticado)/faturas/PortalInvoicesContent.tsx`
- `apps/frontend/src/styles/portal.css`

## Observacoes

- Status online/offline usa sessao PPPoE registrada no banco (nao consulta Mikrotik a cada acesso)
- Faturas exibem PIX/boleto conforme dados ja gerados pelo gateway do provedor
- Token portal expira em 24h, separado do JWT do operador
