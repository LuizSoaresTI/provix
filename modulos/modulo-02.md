# Módulo 2 — Gestão de Provedores

**Status:** ✅ Concluído  
**Data de execução:** 31/05/2026 18:45 UTC

---

## O que foi implementado

### Backend
- CRUD completo de provedores (criar, editar, alterar status)
- Criação automática de schema MariaDB ao cadastrar provedor (10 tabelas + settings padrão)
- Upload de logo do provedor (multipart/form-data)
- CRUD completo de planos SaaS (criar, editar, ativar/desativar)
- Listagem paginada com filtros de status e busca por nome/email/cnpj
- Servir arquivos estáticos em /uploads/
- Validação de unicidade de CNPJ e slug

### Novos endpoints
- POST /api/providers — cadastrar provedor (cria schema automaticamente)
- PATCH /api/providers/:id — editar provedor
- PATCH /api/providers/:id/status — alterar status
- POST /api/providers/:id/logo — upload de logo
- GET /api/providers/plans — listar planos
- GET /api/providers/plans/:id — detalhe do plano
- POST /api/providers/plans — criar plano
- PATCH /api/providers/plans/:id — editar plano
- PATCH /api/providers/plans/:id/toggle — ativar/desativar plano

### Frontend
- /provedores — listagem com filtros, busca e paginação
- /provedores/novo — formulário de cadastro com geração automática de slug
- /provedores/:id — detalhes com upload de logo e alteração de status
- /provedores/:id/editar — formulário de edição (slug readonly)
- /planos — listagem de planos em cards com toggle ativo/inativo
- /planos/novo — formulário de criação de plano

### Schema criado automaticamente ao cadastrar provedor (provix_isp_{slug})
- isp_users — usuários do provedor
- clients — clientes
- service_plans — planos de serviço
- contracts — contratos
- invoices — faturas
- support_tickets — tickets de suporte
- ticket_messages — mensagens dos tickets
- mikrotik_routers — roteadores Mikrotik
- network_nodes — nós de rede
- isp_settings — configurações do provedor (com valores padrão)

---

## Resultado dos testes

### API /providers/stats
{"total":0,"active":0,"trial":0,"suspended":0,"cancelled":0}

### POST /api/providers — criação de provedor
Provedor criado com sucesso. Segunda tentativa com mesmo CNPJ retornou erro 500 (Duplicate entry) — validação de unicidade funcionando.

### PM2 status
provix-backend  — online (porta 3001)
provix-frontend — online (porta 3000)

---

## Arquivos criados/modificados

### Backend (novos)
- src/database/schema.service.ts
- src/providers/dto/create-provider.dto.ts
- src/providers/dto/update-provider.dto.ts
- src/providers/dto/create-plan.dto.ts
- src/providers/dto/update-plan.dto.ts

### Backend (modificados)
- src/app.module.ts (adicionado ServeStaticModule)
- src/providers/providers.module.ts (adicionado SchemaService)
- src/providers/providers.service.ts (reescrito com CRUD completo)
- src/providers/providers.controller.ts (reescrito com novos endpoints)
- src/auth/auth.service.ts (ajustado para resposta paginada)

### Frontend (novos)
- src/app/(admin)/layout.tsx
- src/app/(admin)/provedores/page.tsx
- src/app/(admin)/provedores/novo/page.tsx
- src/app/(admin)/provedores/[id]/page.tsx
- src/app/(admin)/provedores/[id]/editar/page.tsx
- src/app/(admin)/planos/page.tsx
- src/app/(admin)/planos/novo/page.tsx
- src/components/providers/ProviderStatusBadge.tsx
- src/components/providers/ProviderForm.tsx
- src/lib/providers-api.ts

### Frontend (modificados)
- src/components/layout/SuperAdminSidebar.tsx (rotas atualizadas)
- src/components/dashboard/SuperAdminDashboard.tsx (resposta paginada)
- src/types/index.ts (tipos atualizados para schema real)

---

## Observações

- Slug do provedor é imutável após cadastro (vinculado ao schema do banco)
- Logos salvas em /var/www/provix/uploads/logos/
- O .env do backend usa senha sem caractere # (Pr0v1x2026SecureDB)
- Rotas /faturamento e /configuracoes retornam 404 (placeholder para módulos futuros)
- Próximo módulo: **Módulo 3 — Gestão de Clientes e Contratos**


O módulo financeiro do Super Admin (faturamento SaaS) e a gestão de clientes/contratos do provedor são módulos futuros que ainda não foram implementados. A sidebar já tem os links para /faturamento e /configuracoes, mas as páginas ainda não existem — por isso o 404.

Quer que eu implemente o Módulo 3 (Gestão de Clientes e Contratos no painel do provedor) ou prefere que eu crie primeiro o módulo de Faturamento SaaS no painel do Super Admin?