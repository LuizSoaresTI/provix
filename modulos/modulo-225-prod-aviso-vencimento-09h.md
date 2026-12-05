# Aviso no dia do vencimento as 09:00 — producao

Publicacao autorizada por Luiz em 04/12/2026. Backend e frontend. Sem migration.

## Trava

- dns_app: 2.25.197.150
- destino_deploy: app-k3s, namespace provix-test
- AUTORIZADO_POR: Luiz
- escopo: cron 09:00 America/Sao_Paulo + textos RD-Nexus `#fatura_vencimento`
- SuperGet (dado): regra `#fatura_vencimento` weekdays 1–7 (inclui sabado)

## Imagens

| Servico | imagem_anterior | imagem_nova |
|---------|-----------------|-------------|
| backend | docker.io/library/provix-backend:e05f468 | docker.io/library/provix-backend:COMMIT |
| frontend | docker.io/library/provix-frontend:e05f468 | docker.io/library/provix-frontend:COMMIT |

GET https://app.provixisp.com.br/api/health → 200, database=connected. /login → 200.

## Rollback

```bash
ssh root@2.25.197.150
k3s kubectl -n provix-test set image deploy/backend backend=docker.io/library/provix-backend:e05f468
k3s kubectl -n provix-test set image deploy/frontend frontend=docker.io/library/provix-frontend:e05f468
k3s kubectl -n provix-test rollout status deploy/backend --timeout=180s
k3s kubectl -n provix-test rollout status deploy/frontend --timeout=180s
```
