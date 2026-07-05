# Modulo 41 — Upload de certificado nos portadores + novo padrao de caminho

## Descricao

Confirma suporte a upload multipart no CRUD de portadores (`POST/PUT /isp/gateways/accounts`), ajusta o fluxo de criacao (INSERT antes do arquivo) e padroniza **uploads novos** de certificado em `certs/{slug}/{accountId}/`. Migracao de arquivos legados fica para tarefa E2.

## Passo 1 — Inspecao

### Endpoints antigos (`saveEfiConfig`, `saveSicoobConfig`)

| Item | Valor |
|------|-------|
| Interceptor | `FileInterceptor('cert', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } })` |
| Campo multipart | `cert` |
| Limite | 5 MB |
| Tipos | `.p12` (Efi), `.pfx` (Sicoob) — sem filtro MIME explicito no Multer (mesmo padrao desde modulo 09.1/Sicoob) |

Arquivos: `gateways.controller.ts` linhas 32-39 e 57-64; logica de gravacao em `gateways.service.ts`.

### CRUD novo (`POST/PUT /isp/gateways/accounts`)

**Resultado: SUPORTADO** (implementado no modulo 38), com gaps corrigidos nesta tarefa:

| Evidencia | Detalhe |
|-----------|---------|
| `gateways.controller.ts` L116-134 | `@UseInterceptors(FileInterceptor('cert', ...))` identico aos endpoints antigos |
| `gateway-accounts.service.ts` | `createAccount` / `updateAccount` recebem `certFile?: Express.Multer.File` |
| Gap corrigido | POST salvava certificado **antes** do INSERT em `certs/{slug}/` sem `accountId` |
| Gap corrigido | Endpoints antigos e novos usavam `getCertsDir(slug)` sem subpasta por conta |

### Utilitario de diretorio

- **Antes:** `getCertsDir(slug)` → `/var/www/provix/certs/{slug}/`
- **Depois:** `getCertsDir(slug, accountId?)` → com `accountId`: `/var/www/provix/certs/{slug}/{accountId}/` (cria diretorio se nao existir)
- **Novo:** `saveGatewayCertFile()` em `cert-storage.util.ts` — centraliza gravacao com try/catch

## Passo 2 — Ajustes no CRUD (upload ja existia; fluxo e caminho corrigidos)

### POST (criacao)

1. INSERT da linha **sem** caminho de certificado (`pix_cert_path` / `sicoob_cert_path` = NULL)
2. Obtem `insertId`
3. Se `certFile` presente: salva em `certs/{slug}/{accountId}/`, valida senha PFX (Sicoob), UPDATE da coluna de path

### PUT (edicao)

- Sem arquivo novo: **mantem** certificado atual (mesma regra de `client_secret` do modulo 38)
- Com arquivo novo: salva em `certs/{slug}/{id}/`, atualiza coluna; arquivo antigo permanece no disco

## Passo 3 — Novo padrao de caminho (uploads novos)

Formato: `/var/www/provix/certs/{slug}/{accountId}/{tipo}_cert_{timestamp}.{ext}`

Aplicado em:

- `gateway-accounts.service.ts` — POST e PUT
- `gateways.service.ts` — `saveEfiConfig` e `saveSicoobConfig` (conta default/legada usa `existing.id` ou `insertId`)

**Nao movidos:** arquivos ja existentes em `certs/{slug}/` (escopo E2).

## Passo 4 — Testes bflink (evidencia literal)

Ambiente: srv-dev, schema `provix_isp_bflink`, JWT `admin@bflink.local`.

### 1. POST — conta Sicoob id=3 com certificado de teste

**Resposta API (trecho):**
```json
{
  "id": 3,
  "sicoob_cert_path": "/var/www/provix/certs/bflink/3/sicoob_cert_1783228115967.pfx",
  "cert_configured": true
}
```

**Banco:**
```
id=3  sicoob_cert_path=/var/www/provix/certs/bflink/3/sicoob_cert_1783228115967.pfx
```

**Disco:**
```
/var/www/provix/certs/bflink/3/sicoob_cert_1783228115967.pfx  (2547 bytes)
```

### 2. PUT sem reenviar certificado

- Body: apenas `apelido=Sicoob Teste Mod41 Editado`
- **Antes:** `sicoob_cert_path=/var/www/provix/certs/bflink/3/sicoob_cert_1783228115967.pfx`
- **Depois:** `sicoob_cert_path=/var/www/provix/certs/bflink/3/sicoob_cert_1783228115967.pfx` (inalterado)

### 3. PUT com novo certificado

- **Antes:** `.../sicoob_cert_1783228115967.pfx`
- **Depois:** `.../sicoob_cert_1783228117309.pfx`
- **Disco:** ambos os arquivos presentes em `/var/www/provix/certs/bflink/3/`

### 4. Limpeza

- Conta id=3 mantida inativa (`active=0`) apos testes; certificados de teste permanecem no disco (nao apagados nesta tarefa).

## Arquivos

| Acao | Arquivo |
|------|---------|
| Modificado | `apps/backend/src/common/paths.ts` |
| Criado | `apps/backend/src/common/utils/cert-storage.util.ts` |
| Modificado | `apps/backend/src/isp/gateways/gateway-accounts.service.ts` |
| Modificado | `apps/backend/src/isp/gateways/gateways.service.ts` |
| Criado | `modulos/modulo-41-upload-certificado-portadores.md` |

## Nao alterado

- Frontend
- Migracao de certificados legados (tarefa E2)
- `./deploy.sh` (nao executado)

## Observacoes

- Validacao Multer (campo `cert`, 5 MB, memory storage) **reutilizada** dos endpoints antigos — nenhuma regra nova inventada.
- `nfcom.service.ts` continua usando `getCertsDir(slug)` sem `accountId` (certificado NFCom e escopo separado).
