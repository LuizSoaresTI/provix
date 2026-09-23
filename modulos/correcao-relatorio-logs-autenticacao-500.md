# Correcao — 500 no relatorio Logs de Autenticacao PPPoE

data=2026-09-23
tela=https://app.provixisp.com.br/relatorios/tecnico/logs-autenticacao
endpoint=`GET /api/isp/reports/tecnico/logs-autenticacao`
exemplo=`ip=100.64.0.238:1`
ambiente=app-k3s / SuperGet

---

## Causa

1. JOIN `contracts.pppoe_username = pppoe_auth_logs.username` quebrava com ERROR 1267: `utf8mb4_unicode_ci` vs `utf8mb4_uca1400_ai_ci` (tabela de logs criada no MariaDB 11.8).
2. O IP colado como `100.64.0.238:1` nao batia com `100.64.0.238` gravado na sessao.

## Correcao

- JOIN com `COLLATE utf8mb4_unicode_ci` nos dois lados
- IPv4 com `:porta` / `:iface` tambem busca o IP puro
- Falha em `pppoe_auth_logs` ou RADIUS nao derruba o relatorio (cai no fallback de sessoes)

arquivo=`apps/backend/src/isp/reports/reports.service.ts`
