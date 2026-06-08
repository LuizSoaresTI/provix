# OLT — correcao timeout provisionamento Huawei MA5800

## Problema

Ao provisionar ONU via SSH na OLT Huawei MA5800, o comando `ont add` executava com sucesso (`success: 1`, `ONTID :2`), mas o Provix retornava **timeout**. Os comandos seguintes (`ont port native-vlan`, `service-port`) nao eram enviados.

Causas:
1. Prompt `{ <cr>|ont-type<K> }:` apos `ont add` nao era confirmado corretamente
2. Timeout SSH de 30s insuficiente para scripts multi-linha
3. Template preenchido com `{ont_id}` do autofind (ex.: 1), mas a OLT atribui ID diferente (ex.: 2)

## O que foi implementado

### ssh-executor.service.ts
- Deteccao e confirmacao do prompt `{ <cr>|ont-type<K> }:` com Enter
- Prompt privilegiado ampliado (`config-if-gpon...#`)
- Idle 3,5s antes de encerrar sessao
- Fim de provisionamento quando output contem `success: 1` + `ONTID :N`

### onu.service.ts
- Timeout SSH de provisionamento: **120s**
- **Provisionamento em duas fases:**
  - Fase 1: ate `ont add` + primeiro `quit`
  - Parse `ONTID :N` do output
  - Fase 2: demais comandos com `{ont_id}` corrigido
- Se `ont add` falhar (ONT ja existe) mas `ont_id` estiver cadastrado, executa fase 2 (native-vlan + service-port)
- Salva `ont_id` real retornado pela OLT no banco

## Arquivos modificados

- `apps/backend/src/isp/olt/ssh-executor.service.ts`
- `apps/backend/src/isp/olt/onu.service.ts`

## Deploy

Enviar arquivos ao servidor e executar:

```bash
cd /var/www/provix
./deploy.sh backend
```

## Reprovisionar contrato com ONT ja na OLT

Se a ONU ja foi adicionada manualmente (ex.: ONTID 2):

1. Atualizar **ONT ID** no formulario do contrato para **2**
2. Provisionar novamente — fase 1 pode falhar (duplicata), fase 2 aplica VLAN e service-port

Ou remover na OLT antes de reprovisionar completo:

```
interface gpon 0/1
ont delete 0 2
quit
```

## Observacao

Relogio da OLT em 2000 nao afeta o SSH; corrigir NTP na OLT separadamente.
