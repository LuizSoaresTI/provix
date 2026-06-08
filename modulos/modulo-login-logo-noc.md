# Correcao — Logo NOC na tela de login

**Data:** 07/06/2026
**Status:** Implementado localmente (sem deploy)

## Problema

O `<Footer />` global na tela de login criava uma faixa branca separada cobrindo toda a largura, incluindo sobre o lado preto.

## Solucao

- Componente compartilhado `NocBrandLogo.tsx` (hexagono SVG + NOC + TECNOLOGIA INTELIGENTE)
- Login e rodape interno usam o mesmo componente
- Rodape interno: logo NOC a esquerda, `Provix · versao · ano` a direita

## Arquivos criados

- `apps/frontend/src/components/layout/NocBrandLogo.tsx`

## Arquivos modificados

- `apps/frontend/src/components/layout/Footer.tsx`
- `apps/frontend/src/components/auth/LoginForm.tsx`

## Teste local

```bash
cd apps/frontend && npm run dev
# http://localhost:3000/login
```

## Deploy

Aguardar validacao de Luiz antes de `./deploy.sh frontend`.
