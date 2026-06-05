# Módulo 3 — Gestão de Clientes e Contratos

**Status:** ✅ Concluído  
**Data de execução:** 31/05/2026 21:30 UTC

---

## O que foi implementado

### Correção
- Erros 500 em duplicidade de dados agora retornam 409 Conflict com mensagem amigável

### Backend — novos módulos ISP
- `ClientsModule` — CRUD completo de clientes no schema do provedor
- `ServicePlansModule` — CRUD de planos de serviço do provedor
- `ContractsModule` — CRUD de contratos vinculando clientes e planos
- `IspStatsModule` — estatísticas do dashboard do provedor

### Novos endpoints
- GET/POST /api/isp/clients
- GET/PATCH/DELETE /api/isp/clients/:id
- GET /api/isp/clients/stats
- GET/POST /api/isp/service-plans
- GET/PATCH /api/isp/service-plans/:id
- PATCH /api/isp/service-plans/:id/toggle
- GET/POST /api/isp/contracts
- GET/PATCH /api/isp/contracts/:id
- GET /api/isp/contracts/client/:clientId
- PATCH /api/isp/contracts/:id/status
- GET /api/isp/stats

### Frontend — painel do provedor
- Dashboard com métricas reais (clientes, contratos, faturas, tickets)
- /clientes — listagem com busca e filtros
- /clientes/novo — formulário de cadastro
- /clientes/:id — detalhes do cliente
- /clientes/:id/editar — formulário de edição
- /contratos — listagem de contratos
- /contratos/novo — formulário de contrato
- /planos-servico — listagem de planos do provedor
- /planos-servico/novo — formulário de plano
- Sidebar do provedor atualizada com novos itens

### Preparação do schema provix_isp_bflink
- 10 tabelas criadas
- Usuário admin Ramon criado com bcrypt
- Settings padrão inseridos
- Permissões GRANT concedidas ao usuário provix

---

## Resultado dos testes

### Login do provedor
```json
{"access_token":"eyJhbG...","user":{"id":"345d36a0-5d44-11f1-b8dc-bc2411b3a5ee","name":"Ramon","email":"Ramon@bflink.com.br","role":"admin","provider":{"id":"21e73d84-eb4c-4e36-bdea-1139a886dbc8","name":"BFLINK","slug":"bflink"}}}
```

### GET /api/isp/stats
Retorna métricas zeradas (nenhum cliente cadastrado ainda) — correto.

### GET /api/isp/clients
Retorna lista vazia paginada — correto.

### PM2 status
- provix-backend — online (141mb, porta 3001)
- provix-frontend — online (69mb, porta 3000)

---

## Problemas encontrados e soluções

### Workspace hoisting quebrando o backend
O `"workspaces": ["apps/*"]` no package.json raiz fazia o npm mover todas as dependências para um único node_modules na raiz (hoisting). Ao deletar o node_modules raiz para resolver o erro `@types/uuid` no frontend, as dependências do backend também eram removidas, causando crash com `MODULE_NOT_FOUND`.

**Solução:** Remover `"workspaces"` do package.json raiz. Cada app agora tem seu próprio node_modules independente.

### Build local muito lento
A máquina local (v18) demorava demais para compilar o Next.js. A solução foi compactar os fontes com tar (excluindo node_modules e .next), enviar via SCP, e fazer install + build diretamente no servidor que é mais rápido.


## ATENÇÃO ##

## Build NÃO PODE SER EXECURADO DO COMPUTADOR LOCAL, SOMENTE NO SERVIDOR.
## NO COMPUTADOR SOMENTE PARA FAZER A CODIFICAÇÃO DO PROJETO DEPOIS DE PRONTO DEVE-SE SER FEITO O UPLOAD PARA SERVIDOR USANDO SCP E SSH

## A Biuld local estar consumindo muito recuso de hadware
---

## Observações

- Dados dos clientes isolados por schema — cada provedor vê apenas seus próprios clientes
- Soft delete em clientes (status = cancelled, sem exclusão física)
- O package.json raiz não usa mais workspaces (evita hoisting de @types/uuid)
- Próximo módulo: **Módulo 4 — Financeiro (Faturas e Cobranças)**
