# Modulo 62 — Pool de IP Fixo (Frontend) — CONCLUIDO

## Descricao

Interface para o tecnico configurar a faixa de IP fixo no NAS e atribuir/remover IP fixo no contrato do cliente, sem acesso direto ao equipamento de rede.

Depende do backend do **modulo 61** (`modulo-61-pool-ip-fixo-por-nas-backend.md`).

**Status:** concluido e validado em producao (VPS-APP, bflink) em 26/06/2026.

---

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
- A interface nova **nao menciona** Mikrotik, secret ou remote-address ao tecnico

---

## Arquivos criados

| Arquivo | Descricao |
|---------|-----------|
| `apps/frontend/src/lib/nas-ip-pool-api.ts` | Cliente API do pool (`getNasIpPool`, `getNasIpPoolAvailable`) |
| `apps/frontend/src/components/rede/NasFixedIpPoolCard.tsx` | Card de configuracao da faixa no NAS |
| `apps/frontend/src/components/contracts/ContractFixedIpSection.tsx` | Secao IP Fixo na aba Tecnico |
| `modulos/modulo-62-pool-ip-fixo-frontend.md` | Este relatorio |

## Arquivos modificados (frontend)

| Arquivo | Alteracao |
|---------|-----------|
| `apps/frontend/src/lib/network-api.ts` | Tipo `UpdateNasPayload` com faixa de IP |
| `apps/frontend/src/lib/isp-api.ts` | `setContractFixedIp` |
| `apps/frontend/src/app/(admin)/rede/nas/[id]/page.tsx` | Integracao do card Pool de IP Fixo |
| `apps/frontend/src/components/contracts/ContractTechnicalTab.tsx` | Secao IP Fixo no topo da aba |
| `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx` | Props `nas_id` e `ip_address` |

## Endpoints utilizados

| Metodo | Rota | Origem |
|--------|------|--------|
| PATCH | `/isp/nas/:id` | Modulo 61 |
| GET | `/isp/nas/:id/ip-pool` | Modulo 61 |
| GET | `/isp/nas/:id/ip-pool/available` | Modulo 61 |
| PATCH | `/isp/contracts/:id/fixed-ip` | Modulo 61 |

Nenhum endpoint de backend foi alterado neste modulo.

---

## Correcao pos-implantacao (erro 500)

Durante validacao em producao com faixa real `170.244.120.0`–`170.244.120.254` (NAS bflink id=1), o endpoint retornou HTTP 500 ao atribuir o primeiro IP (`.0`).

**Causa:** o Mikrotik rejeita `170.244.120.0` como `remote-address` (endereco de rede). O erro nao era capturado e propagava 500.

**Correcao aplicada** (`e409ea8`, backend):

| Arquivo | Alteracao |
|---------|-----------|
| `fixed-ip-pool.util.ts` | Exclui `.0` e `.255` do pool atribuivel |
| `nas.service.ts` | Valida IP atribuivel; resumo conta apenas hosts validos |
| `mikrotik.service.ts` | Remove `remote-address` via `/ppp/secret/unset` |
| `contracts.service.ts` | `applyMikrotik` com try/catch (aviso em vez de 500) |

Documentacao detalhada: `correcao-fixed-ip-500-rede-broadcast.md`

---

## Testes realizados

### Ambiente de desenvolvimento (contrato descartavel)

| Etapa | Contrato | Resultado |
|-------|----------|-----------|
| Configurar faixa RFC5737 no NAS | NAS id=1, `192.0.2.10`–`192.0.2.15` | OK |
| Resumo do pool | — | `total: 6, disponiveis: 6` |
| Atribuir IP | Contrato id=4 (`teste.modulo61.ipfixo`) | OK |
| Remover IP | Contrato id=4 | OK |
| Cleanup faixa | NAS id=1 | OK |

### Validacao em producao (confirmada pelo usuario)

| Etapa | Contrato | Resultado |
|-------|----------|-----------|
| Faixa real no NAS bflink | `170.244.120.0`–`170.244.120.254` | OK |
| Primeiro IP no seletor | — | `170.244.120.1` (`.0` excluido) |
| Atribuir IP fixo | Contrato id=3 (`luizsoaresti`, ativo) | OK |
| Remover IP fixo | Contrato id=3 | OK |
| Sync Mikrotik | Secret `luizsoaresti` | `remote-address` aplicado e removido com sucesso |

---

## Deploy e versionamento

| Item | Valor |
|------|-------|
| Servidor | VPS-APP `187.77.237.188` |
| Frontend | `./deploy.sh frontend` |
| Backend (correcao) | `./deploy.sh backend` |
| Commits | `dbd3e4a` (frontend), `fa0e4c5` (doc), `e409ea8` (correcao backend) |
| Branch | `main` (push concluido) |

---

## Observacoes importantes

1. **Faixa recomendada:** iniciar em `.1` (ex: `170.244.120.1`–`170.244.120.254`). O sistema ignora `.0` e `.255` automaticamente.
2. **Contrato ativo:** ao atribuir/remover IP, o backend sincroniza o equipamento automaticamente (modulo 61). O tecnico nao ve esse processo na tela.
3. **Contrato sem NAS:** a tela exibe aviso orientando associar um NAS antes de atribuir IP.
4. **NAS sem faixa:** a tela exibe link para `/rede/nas/[id]` para configuracao.

---

## Escopo concluido

- [x] Card Pool de IP Fixo na pagina do NAS
- [x] Resumo total / em uso / disponiveis
- [x] Secao IP Fixo na aba Tecnico do contrato
- [x] Atribuir e remover IP pela interface
- [x] Mensagens de erro claras da API
- [x] Interface sem termos Mikrotik/secret/remote-address
- [x] Deploy VPS-APP
- [x] Correcao erro 500 com faixa real
- [x] Validacao em producao confirmada

**Modulo 62 — finalizado.**
