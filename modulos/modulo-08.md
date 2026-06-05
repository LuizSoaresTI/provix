# Módulo 8 — Planos de Serviço

**Status:** ✅ Concluído  
**Data de execução:** 01/06/2026

---

## O que foi implementado

### Banco de dados
- Campos adicionados em `service_plans`: promo_enabled, promo_price, promo_months

### Backend
- `ServicePlansService` atualizado com suporte a promoção
- Validação: valor promocional deve ser menor que valor normal
- Método `getPriceForMonth` — calcula valor correto por mês do contrato
- `InvoicesService` atualizado para usar `getPriceForMonth` ao gerar faturas
- Nos primeiros X meses → valor promocional; após → valor normal (automático)
- `InvoicesModule` importa `ServicePlansModule` para injeção de dependência

### Frontend
- /configuracoes/planos — listagem de planos com cards e badge de promoção
- /configuracoes/planos/novo — formulário com seção de promoção opcional
- /configuracoes/planos/:id/editar — edição do plano
- /configuracoes → redireciona para /configuracoes/planos
- Menu Configurações com submenu expansível (Planos de Serviço, Usuários)
- Preview em tempo real no formulário de promoção
- PromoBadge nos cards de planos

---

## Observações

- Sem planos cadastrados não é possível gerar faturas
- Promoção é opcional — provedor pode ou não ativar
- Cálculo do mês promocional baseado na data de início do contrato
- Próximo módulo: **Módulo 9 — Portadores + Integração Bancária**
