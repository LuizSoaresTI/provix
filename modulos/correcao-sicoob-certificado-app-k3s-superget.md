# Correcao — Certificado Sicoob SuperGet no app-k3s

**Data:** 2026-09-22  
**Provedor:** superget  
**Sintoma:** erro de certificado ao gerar boleto Sicoob em  
`https://app.provixisp.com.br/clientes/351?tab=financeiro`  
**Causa:** na migracao para o app-k3s (`2.25.197.150` / `10.10.10.3`), o PFX nao foi copiado e o Deployment do backend nao montava `certs/`.

---

## Diagnostico

| Item | Valor |
|------|-------|
| Path no banco (`gateway_configs` id=1) | `/var/www/provix/certs/superget/1/sicoob_cert_1783182315852.pfx` |
| Arquivo na VPS-APP antiga (`187.77.237.188`) | presente, sha256 `3e04ebfbd93d971396603c6609f31dd21fb67816a949a20196eaa1956acd2452` |
| Arquivo no app-k3s (antes) | ausente (`/var/www/provix/certs` inexistente) |
| Volume no Deployment `backend` (antes) | nenhum |

O backend em producao le o caminho absoluto salvo no banco. Sem o arquivo no disco do no e sem `hostPath`, a API respondia erro de certificado.

---

## O que foi feito

1. Empacotado `certs/superget/` na VPS-APP e restaurado no host do app-k3s em `/var/www/provix/certs/superget/` (inclui conta `1` Sicoob e `3` EFI).
2. Permissoes ajustadas para uid `1001` (usuario `provix` do container).
3. Atualizado `infra/app-k3s/deploy-backend.yaml` (no k3s-dev e no app-k3s) com volume `hostPath`:
   - mount `/var/www/provix/certs` (paths legados do banco)
   - mount `/app/certs` (uploads novos com `PROVIX_ROOT=/app`)
4. `kubectl apply` + rollout do Deployment `backend` no namespace `provix-test`.

---

## Validacao

Dentro do pod do backend (sem gerar cobranca):

| Checagem | Resultado |
|----------|-----------|
| Arquivo visivel em `/var/www/provix/certs/superget/1/...pfx` | OK |
| Decrypt da senha (`JWT_SECRET` + scrypt) | OK |
| Passphrase do PFX | OK |
| OAuth mTLS `auth.sicoob.com.br` → `access_token` | HTTP 200 OK |

Checksum do PFX ativo = mesmo da migracao modulo-42.

---

## Arquivos

| Local | Arquivo |
|-------|---------|
| Host app-k3s | `/var/www/provix/certs/superget/**` |
| Manifesto | `/root/provix/infra/app-k3s/deploy-backend.yaml` (k3s-dev + app-k3s) |
| Backup manifesto | `deploy-backend.yaml.bak-certs-*` no k3s-dev |
| Doc | `modulos/correcao-sicoob-certificado-app-k3s-superget.md` (srv-dev) |

Nenhum commit git (certs fora do versionamento; manifesto so em `/root/provix` dos nos k3s).

---

## Observacoes

- Certificados nao vao no git (`certs/` no `.gitignore`). Todo novo no/cluster precisa receber copia + volume.
- NFCom (`nfcom.pfx`) foi copiado junto no host; o microservico `nfcom-service` ainda nao tem mount dedicado — fora do escopo deste incidente (boleto Sicoob).
- Testar no browser: gerar boleto do cliente 351 (aba Financeiro) no SuperGet.
