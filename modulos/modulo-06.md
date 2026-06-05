# Módulo 6 — Refatoração Cadastro Cliente + Contrato + OS

**Status:** ✅ Concluído  
**Data de execução:** 01/06/2026

---

## O que foi implementado

### Banco de dados
- Coluna `rg` adicionada em `clients`
- Colunas adicionadas em `contracts`: type, pop_id, nas_id, portador, payment_method, mac_address, installation_address, billing_address, mikrotik_synced, mikrotik_sync_error
- Tabela `service_orders` criada (id AUTO_INCREMENT)
- Tabela `comodatos` criada

### Backend
- `ServiceOrdersModule` — CRUD completo de ordens de serviço
- `ContractsService` refatorado com integração Mikrotik:
  - Ao criar contrato → cria secret PPPoE desabilitado no Mikrotik
  - Ao ativar → habilita secret PPPoE
  - Ao suspender → muda profile para bloqueio + derruba sessão
  - Ao reativar → restaura profile + derruba sessão
- OS gerada automaticamente ao criar contrato
- Endpoint GET /api/isp/nas/by-pop/:popId
- Endpoint GET /api/isp/clients/technicians

### Frontend
- /clientes/novo — formulário unificado (cliente + contrato + OS) em 3 seções
- /clientes/:id — ficha com 5 abas (Dados, Contratos, OS, Financeiro, Histórico)
- /clientes/:id/contratos/:contractId — tela do contrato com 4 abas (Serviço, Técnico, OS, Financeiro)
- Sidebar: item "Contratos" removido (contratos vivem dentro do cliente)
- NAS filtra dinamicamente pelo POP selecionado
- Busca de CEP via ViaCEP integrada

### Lógica de status do contrato
| Status | Mikrotik |
|---|---|
| inactive | secret criado + DESABILITADO |
| active | secret HABILITADO + profile do plano |
| suspended | profile → BLOQUEIO + sessão derrubada |
| active (de suspended) | profile restaurado + sessão derrubada |

---

## Observações

- Erro na sincronização Mikrotik não impede criação do contrato
- Comodato registrado apenas quando type = residencial_comodato
- Próximo módulo: **Módulo 7 — Modelo de Contrato em PDF**
