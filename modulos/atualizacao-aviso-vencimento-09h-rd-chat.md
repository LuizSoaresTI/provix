# Atualizacao — Aviso no dia do vencimento as 09:00 (Chat RD-Nexus)

## Descricao

Ajusta o disparo automatico de cobranca para **09:00 (America/Sao_Paulo)** e valida o fluxo do SuperGet com Chat RD-Nexus: no dia do vencimento da fatura o Provix monta o modelo e chama o chat; o chat entrega o WhatsApp ao cliente.

## Logica

1. Dias de vencimento em **Dados da Empresa** (`allowed_due_days`) so liberam quais dias o cadastro pode usar.
2. O gatilho do aviso e `invoices.due_date` (status `pending`/`overdue`).
3. Regra com `days_offset = 0` = **no dia do vencimento**.
4. Conta `rd_nexus`: GET com `numero`, `mensagem` (modelo preenchido) e `cliente` (contrato). Sem PDF.
5. O scheduler percorre **todos** os provedores ativos/trial; so envia quem tem conta + regra ativas. SuperGet e o unico com RD-Chat hoje; o sistema ja fica pronto para os demais.

## O que foi alterado

- Cron do aviso automatico: de `08:10` para `09:00` com `timeZone: America/Sao_Paulo`.
- SuperGet (producao): regra `#fatura_vencimento` (id 1) — `days_offset=0`, conta `Rd-chat` (id 2), weekdays passando a incluir **sabado (7)** (antes 1–6 e o aviso de sabado era pulado), template sem espaco no final.
- Texto da tela SMS/WhatsApp e exemplo de template RD alinhados ao `#fatura_vencimento`.

## Arquivos modificados

- `apps/backend/src/isp/messaging/messaging-alert-scheduler.service.ts`
- `apps/frontend/src/app/(admin)/configuracoes/sms/page.tsx`
- `apps/frontend/src/lib/messaging.ts`
- `modulos/atualizacao-aviso-vencimento-09h-rd-chat.md`

## SuperGet — estado da regra

| Campo | Valor |
|-------|--------|
| Conta | Rd-chat (`rd_nexus`, id 2, default, purpose_billing) |
| Regra | `#fatura_vencimento` (id 1, ativa) |
| days_offset | 0 (no dia) |
| template | `#fatura_vencimento\|{cliente}\|{idcontrato}` |
| weekdays | 1–7 (todos os dias) |
| attach_boleto | 0 |

## Observacoes

- Nao dispara envio em massa neste deploy. O proximo ciclo automatico e as **09:00**.
- Botao **Executar agora** na tela de regras continua disponivel para teste controlado.
- Regra `#aviso_vencimento_mais_30_dias` (offset 30) permanece independente.
