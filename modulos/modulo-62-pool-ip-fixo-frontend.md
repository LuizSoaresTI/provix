# Modulo 62 — Pool de IP Fixo (Frontend)

## Descricao

Interface para o tecnico configurar a faixa de IP fixo no NAS e atribuir/remover IP fixo no contrato do cliente, sem acesso direto ao equipamento de rede.

## O que foi implementado

### Tarefa 1 — Faixa no NAS (`/rede/nas/[id]`)

- Card **Pool de IP Fixo** com campos "Inicio da faixa" e "Fim da faixa"
- Botao Salvar via `PATCH /isp/nas/:id` (`fixedIpRangeStart`, `fixedIpRangeEnd`)
- Resumo do pool via `GET /isp/nas/:id/ip-pool` (total, em uso, disponiveis)
- Campos vazios quando a faixa ainda nao esta configurada

### Tarefa 2 — IP fixo no contrato (aba Tecnico)

- Secao **IP Fixo** no topo da aba Tecnico do contrato
- Aviso quando contrato sem NAS associado
- Aviso com link para o NAS quando o pool nao esta configurado
- Exibicao do IP atual com botao **Remover IP Fixo**, ou seletor de IPs disponiveis + **Atribuir**
- Chamadas `GET /isp/nas/:id/ip-pool/available` e `PATCH /isp/contracts/:id/fixed-ip`
- Mensagens de erro da API exibidas ao usuario (sem erros genericos)

## Arquivos criados

- `apps/frontend/src/lib/nas-ip-pool-api.ts`
- `apps/frontend/src/components/rede/NasFixedIpPoolCard.tsx`
- `apps/frontend/src/components/contracts/ContractFixedIpSection.tsx`
- `modulos/modulo-62-pool-ip-fixo-frontend.md`

## Arquivos modificados

- `apps/frontend/src/lib/network-api.ts` — tipo `UpdateNasPayload` com faixa de IP
- `apps/frontend/src/lib/isp-api.ts` — `setContractFixedIp`
- `apps/frontend/src/app/(admin)/rede/nas/[id]/page.tsx` — card Pool de IP Fixo
- `apps/frontend/src/components/contracts/ContractTechnicalTab.tsx` — secao IP Fixo
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx` — props para aba Tecnico

## Endpoints utilizados (backend modulo 61 — sem alteracao)

| Metodo | Rota |
|--------|------|
| PATCH | `/isp/nas/:id` |
| GET | `/isp/nas/:id/ip-pool` |
| GET | `/isp/nas/:id/ip-pool/available` |
| PATCH | `/isp/contracts/:id/fixed-ip` |

## Observacoes

- A interface nova nao menciona Mikrotik, secret ou remote-address ao tecnico
- Deploy: `./deploy.sh frontend` na VPS-APP (187.77.237.188)
- Teste realizado com contrato descartavel bflink id=4 (`teste.modulo61.ipfixo`) e NAS id=1

## Testes (26/06/2026)

| Etapa | Resultado |
|-------|-----------|
| PATCH NAS faixa `192.0.2.10`–`192.0.2.15` | OK — resumo `total: 6, in_use: 0, available: 6` |
| GET `/ip-pool/available` | OK — 6 IPs listados |
| PATCH contrato 4 com `192.0.2.10` | OK — `ip_address=192.0.2.10` no banco |
| PATCH remover IP (`null`) | OK — `ip_address=NULL` |
| Cleanup faixa NAS | OK — faixa voltou a NULL |
| Deploy frontend VPS-APP | OK — build Next.js sem erros |
| Commit/push | `dbd3e4a` |

Contrato real id=1 e superget nao foram alterados.
