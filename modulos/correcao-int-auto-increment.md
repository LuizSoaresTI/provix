# Correcao — IDs INT AUTO_INCREMENT

**Data:** 05/06/2026
**Status:** Concluido (producao)

## O que foi feito

- Schema `provix_isp_bflink` recriado do zero
- Todos os IDs de `clients`, `contracts`, `invoices` e `service_plans`
  migrados de UUID (CHAR 36) para INT UNSIGNED AUTO_INCREMENT
- Migration master `v001` (`create-schema.js`) atualizada com nova estrutura
- Migration `v002_modulo_olt.js` atualizada: `contract_onus.contract_id` INT UNSIGNED
- Script `scripts/recreate-schema-int-ids.js` criado para recriar schemas de provedores
- Backend atualizado para usar `insertId` em vez de gerar UUID
- IDs agora sao: 1, 2, 3, 4... em vez de `079d50f7-...`

## Arquivos criados

- `apps/backend/scripts/recreate-schema-int-ids.js`

## Arquivos modificados

- `apps/backend/scripts/migrations/lib/create-schema.js`
- `apps/backend/scripts/migrations/v002_modulo_olt.js`
- `apps/backend/src/isp/clients/clients.service.ts`
- `apps/backend/src/isp/clients/clients.controller.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/contracts/contracts.controller.ts`
- `apps/backend/src/isp/contracts/dto/create-contract.dto.ts`
- `apps/backend/src/isp/contracts/dto/update-contract.dto.ts`
- `apps/backend/src/isp/invoices/invoices.service.ts`
- `apps/backend/src/isp/invoices/invoices.controller.ts`
- `apps/backend/src/isp/invoices/dto/generate-invoice.dto.ts`
- `apps/backend/src/isp/service-plans/service-plans.service.ts`
- `apps/backend/src/isp/service-plans/service-plans.controller.ts`
- `apps/backend/src/isp/pops/pops.service.ts`
- `apps/backend/src/isp/nas/nas.service.ts`
- `apps/backend/src/isp/contract-models/contract-models.service.ts`
- `apps/backend/src/isp/users/users.service.ts`

## Uso do script de recriacao

```bash
cd /var/www/provix/apps/backend
node scripts/recreate-schema-int-ids.js --slug=bflink
```

Admin recriado automaticamente:
- Login: `admin.bflink`
- Senha: `Admin@2026`

## Producao (05/06/2026)

- Schema `provix_isp_bflink` recriado em `45.169.83.155`
- Deploy `./deploy.sh all` concluido
- Validacao: `clients`, `contracts`, `invoices`, `service_plans`, `isp_users` com `int unsigned auto_increment`

## Impacto

- Dados de teste do bflink foram perdidos (esperado)
- Novos provedores ja nascem com estrutura correta via migration v001
- Sistema mais simples, legivel e eficiente
