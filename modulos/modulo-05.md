# Módulo 5 — Rede (POP, NAS, Mikrotik)

**Status:** ✅ Concluído  
**Data de execução:** 01/06/2026

---

## O que foi implementado

### Banco de dados
- Tabela `pops` criada no schema `provix_isp_bflink`
- Tabela `nas` criada no schema `provix_isp_bflink`

### Backend
- `PopsModule` — CRUD completo de POPs (pontos de presença)
- `NasModule` — CRUD completo de NAS (concentradores)
- `MikrotikService` — integração com RouterOS API via node-routeros:
  - Testar conexão e obter identity do equipamento
  - Criar profile e pool de bloqueio automaticamente ao cadastrar NAS
  - Sincronizar planos de internet (cria/atualiza profiles PPP no Mikrotik)
  - Listar secrets PPPoE cadastrados no equipamento
  - Desconectar sessão ativa
- Senhas dos NAS criptografadas com AES-256-CBC (chave derivada do JWT_SECRET)

### Endpoints
- GET/POST /api/isp/pops
- GET/PATCH /api/isp/pops/:id
- PATCH /api/isp/pops/:id/toggle
- GET/POST /api/isp/nas
- GET/PATCH /api/isp/nas/:id
- PATCH /api/isp/nas/:id/toggle
- POST /api/isp/nas/:id/test — testa conexão com o Mikrotik
- POST /api/isp/nas/:id/sync-plans — sincroniza planos como profiles PPP
- GET /api/isp/nas/:id/sessions — lista secrets PPPoE do equipamento

### Frontend
- /rede — visão geral com cards de POPs e NAS (contagem + link)
- /rede/pops — listagem de POPs em cards com toggle ativo/inativo
- /rede/pops/novo — formulário de cadastro de POP
- /rede/nas — listagem de NAS em tabela com tipo, POP, host, status
- /rede/nas/novo — formulário dinâmico (campos mudam conforme tipo selecionado)
- /rede/nas/:id — detalhes do NAS com botões testar/sincronizar e tabela de secrets

### Dependência adicionada
- `node-routeros` ^1.6.9 — biblioteca de comunicação com API RouterOS

---

## Lógica de integração Mikrotik

### Ao cadastrar NAS tipo Mikrotik API:
1. Testa conexão automaticamente
2. Cria pool de bloqueio (ex: `bloqueio-pool` com range `10.24.0.0/22`)
3. Cria profile de bloqueio (ex: `bloqueio` com rate-limit 512k/512k)
4. Sincroniza planos de serviço ativos como profiles PPP
5. Atualiza `last_sync_at` e `last_check_status`

### Sincronização de planos:
- Para cada plano ativo do provedor, cria/atualiza um profile PPP no Mikrotik
- Nome do profile: slug do plano (lowercase, sem espaços)
- Rate-limit: `{download}M/{upload}M`
- Se não há planos cadastrados, retorna 0 sincronizados (esperado)

### Fluxo de contrato (implementado):
- Contrato INATIVO → secret PPPoE criado/habilitado ao ativar (`syncPppoeSecret` enable=true)
- Contrato ATIVO → secret habilitado com profile do plano
- Contrato SUSPENSO → profile muda para `suspenso` + sessao derrubada
- Contrato REATIVADO (suspenso→ativo) → profile restaurado + sessao derrubada
- Contrato CANCELADO → pode ser restaurado para INATIVO via `POST .../reactivate`
- Troca login/senha PPPoE → atualiza Mikrotik + derruba sessao

---

## Atualizacao 08/06/2026

Ver `modulo-05-atualizacao-pppoe-reativacao.md` para detalhes de:
- Correcao ativacao PPPoE no Mikrotik
- Reativacao de contrato cancelado (volta como inactive)
- Troca de login e senha PPPoE na aba Servico

---

## Observações

- A sincronização retorna "0 plano(s)" se não houver planos de serviço cadastrados — cadastrar planos primeiro em /planos-servico/novo
- Rotas /suporte e /configuracoes ainda são placeholder (404 esperado)
- Rota /rede/pops/:id/editar não implementada neste módulo (apenas cadastro)
- Próximo módulo: **Módulo 6 — Suporte (Tickets)**
