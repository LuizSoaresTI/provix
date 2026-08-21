#!/bin/bash
# Aplica UFW + allow-list DOCKER-USER para um NAS RADIUS.
# Uso: provix-ensure-radius-fw.sh <container> <src_ipv4> <auth_port> <acct_port> <coa_host_port>
# Idempotente. Chamado pelo NasService via SSH (freeradius-docker).
set -euo pipefail

NAME="${1:-}"
SRC="${2:-}"
AUTH_PORT="${3:-}"
ACCT_PORT="${4:-}"
COA_PORT="${5:-}"
ALLOW_FILE="${PROVIX_RADIUS_FW_ALLOW:-/usr/local/etc/provix-radius-fw.allow}"
RESTRICT_SH=/usr/local/sbin/docker-user-portainer-restrict.sh

if [[ ! "$NAME" =~ ^freeradius-[a-z0-9-]+$ ]]; then
  echo "ERRO: container invalido: ${NAME}" >&2
  exit 1
fi
if [[ ! "$SRC" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  echo "ERRO: IPv4 invalido: ${SRC}" >&2
  exit 1
fi
for oct in ${SRC//./ }; do
  if [ "$oct" -lt 0 ] || [ "$oct" -gt 255 ]; then
    echo "ERRO: IPv4 invalido: ${SRC}" >&2
    exit 1
  fi
done
for p in "$AUTH_PORT" "$ACCT_PORT" "$COA_PORT"; do
  if [[ ! "$p" =~ ^[0-9]+$ ]] || [ "$p" -lt 1 ] || [ "$p" -gt 65535 ]; then
    echo "ERRO: porta invalida: ${p}" >&2
    exit 1
  fi
done

mkdir -p "$(dirname "$ALLOW_FILE")"
touch "$ALLOW_FILE"
if ! grep -qxF "${NAME} ${SRC}" "$ALLOW_FILE"; then
  echo "${NAME} ${SRC}" >> "$ALLOW_FILE"
  echo "allow-list: adicionado ${NAME} ${SRC}"
else
  echo "allow-list: ja existe ${NAME} ${SRC}"
fi

ufw_has() {
  local port="$1"
  ufw status 2>/dev/null | grep -F "${port}/udp" | grep -Fq "$SRC"
}

for port in "$AUTH_PORT" "$ACCT_PORT" "$COA_PORT"; do
  if ufw_has "$port"; then
    echo "ufw: ja existe ${SRC} -> ${port}/udp"
  else
    ufw allow from "$SRC" to any port "$port" proto udp comment "provix-radius-${NAME}"
    echo "ufw: allow ${SRC} -> ${port}/udp"
  fi
done

if [ -x "$RESTRICT_SH" ]; then
  "$RESTRICT_SH"
else
  echo "AVISO: ${RESTRICT_SH} nao executavel — DOCKER-USER nao reconciliado" >&2
fi
