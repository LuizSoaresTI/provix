# Correcao — consulta offline trazia cliente online

## Descricao

Na tela Consulta, o filtro Status conexao = Offline com Status Ativo, POP e NAS (HI-DIGITAL, PEDRO VELHO / PEDRO-VELHO) devolvia contratos que estavam online no roteador. Exemplo: JOAO FIRMINO DA SILVA, cliente 549, contrato 562.

A coluna Conexao lia `pppoe_sessions` (sessao com `disconnected_at` nulo, pelo `contract_id`). A ficha do contrato, em Informacoes Tecnicas, pergunta o Mikrotik na hora. Quem conectou depois da ultima sincronizacao, ou cuja sessao aberta estava gravada so no login, entrava como offline.

## O que foi alterado

- A consulta por Offline, Online ou Online com IPv6 atualiza as sessoes do NAS Mikrotik antes de filtrar. Com NAS escolhido, so esse roteador. So com POP, os NAS daquele POP. Sem os dois, os NAS Mikrotik ativos do provedor.
- Sessao aberta conta pelo contrato ou pelo mesmo login no mesmo NAS.
- A leitura de `/ppp/active` passa a conferir `count-only`. Se faltar mais do que uma pequena folga, ninguem e encerrado no banco. Quem veio na lista continua sendo aberto ou atualizado.
- A listagem do roteador espera ate 45 segundos. A consulta de um cliente continua em 15 segundos.
- Falha ao falar com o Mikrotik nao cancela a consulta. Ela segue com o que ja estava no banco.

## Arquivos modificados

- `apps/backend/src/isp/consulta/consulta.service.ts`
- `apps/backend/src/isp/consulta/consulta.module.ts`
- `apps/backend/src/isp/pppoe/pppoe.service.ts`
- `apps/backend/src/isp/nas/mikrotik.service.ts`

## Endpoints

Nenhum endpoint novo. `GET /api/isp/consulta` e `GET /api/isp/consulta/pdf` passam a esperar a leitura do Mikrotik quando o filtro de conexao esta preenchido.

## Producao

Publicado no app-k3s, namespace provix-test, em 17/12/2026. Autorizado por Luiz. Sem commit no GitHub: o teste vem antes.

| Servico | imagem anterior | imagem nova |
|---------|-----------------|-------------|
| backend | docker.io/library/provix-backend:b611f42 | docker.io/library/provix-backend:consulta-offline-20261217 |

Frontend, olt-service e nfcom-service nao mudaram. Nenhuma migration.

Pod novo: backend-6f6b98bd66-pr84z, Running, restarts=0. GET https://app.provixisp.com.br/api/health respondeu 200 com banco conectado.

Para voltar:

```bash
ssh app-k3s
k3s kubectl -n provix-test set image deploy/backend backend=docker.io/library/provix-backend:b611f42
k3s kubectl -n provix-test rollout status deploy/backend --timeout=180s
```

## Observacoes

- NAS RADIUS continua em `radacct`. Esta correcao e o caminho Mikrotik, que e o da HI-DIGITAL (PEDRO-VELHO).
- A primeira consulta com filtro de conexao pode demorar o tempo da leitura do roteador.
- O cron de 1 minuto usa a mesma reconciliacao, com a protecao da contagem.
