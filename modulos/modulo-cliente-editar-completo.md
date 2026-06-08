# Cliente — edicao completa de cadastro

**Data:** 06/06/2026

## Problema

A tela `/clientes/[id]/editar` permitia alterar apenas nome, CPF/CNPJ, e-mail, status e observacoes. Endereco, telefone, WhatsApp e data de nascimento nao podiam ser editados.

## O que foi implementado

Formulario de edicao alinhado ao cadastro (`/clientes/novo`):

- Dados pessoais: nome, CPF/CNPJ, nascimento, e-mail, telefone, WhatsApp, status
- Endereco completo: CEP (busca ViaCEP), rua, numero, complemento, bairro, cidade, estado
- Observacoes

O backend (`PATCH /api/isp/clients/:id`) ja aceitava todos esses campos — correcao apenas no frontend.

## Arquivos modificados

- `apps/frontend/src/app/(admin)/clientes/[id]/editar/page.tsx`

## Deploy

```bash
cd /var/www/provix && ./deploy.sh frontend
```
