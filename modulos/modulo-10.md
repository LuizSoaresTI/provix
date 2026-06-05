# Módulo 10 — Gestão de Usuários e Permissões

**Status:** ✅ Concluído  
**Data de execução:** 01/06/2026  
**Deploy:** servidor `45.169.83.155` — migration e build concluídos

---

## Objetivo

Cadastro completo de usuários do sistema (provedor) com perfis e permissões por módulo. Corrige o bloqueio do Módulo 6: sem técnicos cadastrados o select da OS de instalação ficava vazio (`GET /api/isp/clients/technicians`).

---

## O que foi implementado

### Banco de dados

- Tabela `isp_users` **evoluída** em cada schema `provix_isp_{slug}` (não recriada — mantém UUID e usuários existentes do Módulo 2)
- Colunas adicionadas via migration: `cpf`, `phone`, endereço (`zip_code`, `address`, `address_number`, `neighborhood`, `city`, `state`), `job_title`, `login`, `permissions` (JSON), `active`
- Sincronização `active` ↔ `is_active` para compatibilidade com login legado
- Roles legados `operator` e `support` mapeados para `attendant`
- `login` preenchido automaticamente a partir do e-mail quando ausente
- Usuário admin padrão criado apenas se não existir admin no schema (`login=admin.{slug}`, senha `Admin@2026`)

**Script:** `apps/backend/scripts/migrate-module-10.js`

### Perfis disponíveis

| Perfil        | Slug          | Acesso padrão                          |
|---------------|---------------|----------------------------------------|
| Administrador | `admin`       | Acesso total                           |
| Atendente     | `attendant`   | Clientes, contratos, OS                |
| Técnico       | `technician`  | OS, rede (clientes só visualização)    |
| Financeiro    | `financial`   | Financeiro, relatórios                 |

### Permissões (JSON)

Estrutura padrão por perfil em `DEFAULT_PERMISSIONS` (`users.service.ts`). Campo `permissions` na tabela = override individual; `NULL` = usa só o padrão do perfil.

Módulos: `dashboard`, `clients`, `contracts`, `service_orders`, `financial`, `network`, `reports`, `settings` (com flag `users`).

### Backend

- **`IspUsersModule`** — `apps/backend/src/isp/users/`
  - `users.service.ts` — CRUD, merge de permissões, técnicos, toggle ativo
  - `users.controller.ts` — rotas REST
  - DTOs: `create-user.dto.ts`, `update-user.dto.ts`, `update-permissions.dto.ts`
- Registrado em `app.module.ts`
- **`ClientsService.getTechnicians`** — query em `isp_users` com `role IN ('technician', 'admin')`
- **`AuthService.loginProvider`** — filtro `COALESCE(active, is_active) = 1`

### Endpoints

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/isp/users` | Lista usuários (ativos e inativos) |
| GET | `/api/isp/users/technicians` | Técnicos + admins para select da OS |
| GET | `/api/isp/users/:id` | Detalhe do usuário |
| GET | `/api/isp/users/:id/permissions` | Permissões efetivas (merge) |
| POST | `/api/isp/users` | Criar usuário |
| PATCH | `/api/isp/users/:id` | Editar usuário |
| PATCH | `/api/isp/users/:id/permissions` | Atualizar permissões (`null` = restaurar padrão) |
| PATCH | `/api/isp/users/:id/toggle` | Ativar/desativar (soft: `active = 0`) |

Mantido para compatibilidade com formulário de clientes:

| GET | `/api/isp/clients/technicians` | Mesma lógica de técnicos (Módulo 6) |

### Frontend

- **`/configuracoes/usuarios`** — listagem, busca, filtro por perfil, menu Editar / Permissões / Ativar-Desativar
- **`UserFormModal`** — dados pessoais, endereço (ViaCEP), perfil, login sugerido, senha
- **`PermissionsModal`** — tabela de checkboxes por módulo, “Restaurar Padrão”
- **`UserRoleBadge`** — cores por perfil (admin vermelho, técnico azul, etc.)
- **`src/lib/users-api.ts`** — cliente HTTP
- Item **Usuários** no submenu Configurações (já existia desde Módulo 8; agora com página funcional)

---

## Arquivos criados

```
apps/backend/src/isp/users/
├── users.module.ts
├── users.controller.ts
├── users.service.ts
└── dto/
    ├── create-user.dto.ts
    ├── update-user.dto.ts
    └── update-permissions.dto.ts

apps/backend/scripts/migrate-module-10.js

apps/frontend/src/lib/users-api.ts
apps/frontend/src/components/users/
├── UserRoleBadge.tsx
├── UserFormModal.tsx
└── PermissionsModal.tsx
apps/frontend/src/app/(admin)/configuracoes/usuarios/page.tsx
```

## Arquivos modificados

```
apps/backend/src/app.module.ts              → import IspUsersModule
apps/backend/src/isp/clients/clients.service.ts → getTechnicians()
apps/backend/src/auth/auth.service.ts       → COALESCE(active, is_active)
```

---

## Deploy realizado

```bash
# Local — compactar
cd /var/www/html/provix
tar -czf provix-modulo10.tar.gz [arquivos do módulo]

# Enviar
scp provix-modulo10.tar.gz root@45.169.83.155:/var/www/provix/

# Servidor
cd /var/www/provix && tar -xzf provix-modulo10.tar.gz
cd apps/backend
node scripts/migrate-module-10.js    # → Migração 10 concluída!
npm install --legacy-peer-deps       # conflito peer Nest 10 vs serve-static 5
npm run build
cd ../frontend && npm install && npm run build
pm2 restart provix-backend provix-frontend && pm2 save
```

---

## Problemas encontrados e soluções

### `npm ERESOLVE` no backend

**Causa:** `@nestjs/serve-static@5.0.5` exige `@nestjs/common@^11`, projeto usa Nest **10**.

**Solução no deploy:** `npm install --legacy-peer-deps` antes do build.

**Solução definitiva (recomendada):** fixar no `package.json` → `"@nestjs/serve-static": "^4.0.2"` (peer compatível com Nest 10).

### Schema legado `isp_users`

A tabela criada no Módulo 2 usa `id` UUID e `is_active`. A migration **altera in place** em vez de `DROP`/recriar, preservando usuários como o admin BFLINK (Ramon).

---

## Validação

Após deploy, conferir no painel do provedor:

1. **Configurações → Usuários** — listar, criar técnico/atendente
2. **Clientes → Novo** — select **Técnico** na OS com usuários `technician` ou `admin`
3. Login de provedor continua funcionando com e-mail + senha existentes

Teste via API (token JWT do provedor):

```bash
curl -s http://localhost:3001/api/isp/users -H "Authorization: Bearer $TOKEN"
curl -s http://localhost:3001/api/isp/users/technicians -H "Authorization: Bearer $TOKEN"
curl -s http://localhost:3001/api/isp/clients/technicians -H "Authorization: Bearer $TOKEN"
```

---

## Observações

- **Nunca** `DELETE FROM` em usuários — desativação via `active = 0` / `is_active = 0`
- `providerSlug` sempre do JWT (`@ProviderSlug()`)
- Técnicos na OS = `role` `technician` ou `admin`
- Admin padrão da migration: senha `Admin@2026` — **trocar no primeiro acesso**
- IDs permanecem **UUID** (compatível com Módulo 2 e OS/contratos)
- Próximo módulo sugerido: **Módulo 9.2 — Integração Asaas** ou **Módulo 9.3 — Scheduler de cobranças**

---

*Provix · Módulo 10 · Documentação atualizada após deploy em 01/06/2026*
